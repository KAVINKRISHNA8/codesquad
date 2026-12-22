import { getDateKey, shiftDateKey } from './store.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCalendar(rawCalendar, timeZone = 'Asia/Kolkata') {
  const map = {};
  if (!rawCalendar) return map;
  const parsed = typeof rawCalendar === 'string' ? JSON.parse(rawCalendar) : rawCalendar;
  for (const [ts, count] of Object.entries(parsed || {})) {
    const numCount = Number(count) || 0;
    if (numCount <= 0) continue;
    const asNumber = Number(ts);
    if (Number.isFinite(asNumber) && asNumber > 100000000) {
      const dateKey = getDateKey(new Date(asNumber * 1000), timeZone);
      map[dateKey] = (map[dateKey] || 0) + numCount;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) {
      map[ts] = (map[ts] || 0) + numCount;
    }
  }
  return map;
}

function computeStreakFromCalendar(calendar, timeZone = 'Asia/Kolkata') {
  const today = getDateKey(new Date(), timeZone);
  let start = today;
  if (!calendar[today] || calendar[today] <= 0) {
    const yesterday = shiftDateKey(today, -1);
    if (!calendar[yesterday] || calendar[yesterday] <= 0) return 0;
    start = yesterday;
  }
  let streak = 0;
  let cursor = start;
  for (let i = 0; i < 365; i++) {
    if ((calendar[cursor] || 0) > 0) {
      streak++;
      cursor = shiftDateKey(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function cleanLeetCodeHandle(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(/leetcode\.com\/(?:u\/)?([^/?#]+)/i);
  return (urlMatch ? urlMatch[1] : raw).replace(/^@/, '').trim();
}

export function cleanGfgHandle(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(/geeksforgeeks\.org\/(?:user|profile)\/([^/?#]+)/i);
  return (urlMatch ? urlMatch[1] : raw).replace(/^@/, '').trim();
}

export async function fetchLeetCodeStats(username, timeZone = 'Asia/Kolkata') {
  const handle = cleanLeetCodeHandle(username);
  if (!handle) return { ok: false, skipped: true, message: 'No LeetCode username' };

  const query = `
    query getUserProfile($username: String!) {
      matchedUser(username: $username) {
        username
        profile {
          ranking
          userAvatar
        }
        submitStatsGlobal {
          acSubmissionNum {
            difficulty
            count
          }
        }
        userCalendar {
          streak
          totalActiveDays
          submissionCalendar
        }
      }
      recentAcSubmissionList(username: $username, limit: 20) {
        title
        titleSlug
        timestamp
      }
    }
  `;

  try {
    const res = await fetchWithTimeout('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        Referer: `https://leetcode.com/u/${encodeURIComponent(handle)}/`,
        Origin: 'https://leetcode.com',
      },
      body: JSON.stringify({ query, variables: { username: handle } }),
    });

    if (!res.ok) {
      return { ok: false, source: 'live', message: `LeetCode returned HTTP ${res.status}` };
    }

    const json = await res.json();
    const user = json?.data?.matchedUser;
    if (!user) {
      return { ok: false, source: 'live', message: `LeetCode user "${handle}" not found` };
    }

    const counts = { All: 0, Easy: 0, Medium: 0, Hard: 0 };
    for (const item of user.submitStatsGlobal?.acSubmissionNum || []) {
      counts[item.difficulty] = Number(item.count) || 0;
    }

    const calendar = normalizeCalendar(user.userCalendar?.submissionCalendar, timeZone);
    const derivedStreak = computeStreakFromCalendar(calendar, timeZone);
    const apiStreak = Number(user.userCalendar?.streak) || 0;

    const recentSubmissions = (json?.data?.recentAcSubmissionList || []).map((s) => ({
      title: s.title,
      slug: s.titleSlug,
      difficulty: null,
      platform: 'leetcode',
      url: `https://leetcode.com/problems/${s.titleSlug}/`,
      timestamp: Number(s.timestamp) ? Number(s.timestamp) * 1000 : Date.now(),
    }));

    return {
      ok: true,
      source: 'live',
      message: 'Synced live from LeetCode',
      data: {
        totalSolved: counts.All,
        easy: counts.Easy,
        medium: counts.Medium,
        hard: counts.Hard,
        ranking: Number(user.profile?.ranking) || null,
        avatar: user.profile?.userAvatar || null,
        streak: Math.max(apiStreak, derivedStreak),
        totalActiveDays: Number(user.userCalendar?.totalActiveDays) || Object.keys(calendar).length,
        calendar,
        recentSubmissions,
      },
    };
  } catch (err) {
    const reason = err.name === 'AbortError' ? 'Request timed out' : err.message;
    return { ok: false, source: 'live', message: `LeetCode sync failed: ${reason}` };
  }
}

function extractGfgNumber(value) {
  const num = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(num) ? num : 0;
}

function parseGfgProfileHtml(html) {
  // Strategy 1: __NEXT_DATA__ script payload (used by newer Next.js GFG profile pages)
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (nextDataMatch) {
    try {
      const payload = JSON.parse(nextDataMatch[1]);
      const pageProps = payload?.props?.pageProps || {};
      const userInfo = pageProps.userInfo || pageProps.profileData || pageProps.data?.userInfo || null;
      const submissions = pageProps.userSubmissionsInfo || pageProps.submissionsInfo || null;

      if (userInfo || submissions) {
        const school = Array.isArray(submissions?.School)
          ? submissions.School.length
          : Object.keys(submissions?.School || {}).length;
        const basic = Array.isArray(submissions?.Basic)
          ? submissions.Basic.length
          : Object.keys(submissions?.Basic || {}).length;
        const easy = Array.isArray(submissions?.Easy)
          ? submissions.Easy.length
          : Object.keys(submissions?.Easy || {}).length;
        const medium = Array.isArray(submissions?.Medium)
          ? submissions.Medium.length
          : Object.keys(submissions?.Medium || {}).length;
        const hard = Array.isArray(submissions?.Hard)
          ? submissions.Hard.length
          : Object.keys(submissions?.Hard || {}).length;
        const breakdownTotal = school + basic + easy + medium + hard;
        const totalSolved =
          extractGfgNumber(userInfo?.total_problems_solved) || breakdownTotal;

        if (totalSolved > 0 || userInfo) {
          return {
            totalSolved,
            school,
            basic,
            easy,
            medium,
            hard,
            codingScore: extractGfgNumber(userInfo?.score || userInfo?.overall_coding_score),
            streak: extractGfgNumber(userInfo?.pod_solved_current_streak || userInfo?.current_streak || userInfo?.pod_solved_longest_streak),
          };
        }
      }
    } catch {
      // fall through to regex extraction
    }
  }

  // Strategy 2: resilient embedded JSON key regex extraction
  const totalMatch =
    html.match(/"total_problems_solved"\s*:\s*(\d+)/i) ||
    html.match(/Problems\s*Solved[^0-9]{0,40}(\d+)/i);
  const scoreMatch =
    html.match(/"overall_coding_score"\s*:\s*(\d+)/i) ||
    html.match(/"score"\s*:\s*(\d+)/i) ||
    html.match(/Coding\s*Score[^0-9]{0,40}(\d+)/i);
  const streakMatch =
    html.match(/"pod_solved_current_streak"\s*:\s*(\d+)/i) ||
    html.match(/"current_streak"\s*:\s*(\d+)/i) ||
    html.match(/"pod_solved_longest_streak"\s*:\s*(\d+)/i);

  if (totalMatch) {
    return {
      totalSolved: Number(totalMatch[1]) || 0,
      school: 0,
      basic: 0,
      easy: 0,
      medium: 0,
      hard: 0,
      codingScore: scoreMatch ? Number(scoreMatch[1]) || 0 : 0,
      streak: streakMatch ? Number(streakMatch[1]) || 0 : 0,
    };
  }

  return null;
}

export async function fetchGfgStats(username, existingGfg = null, timeZone = 'Asia/Kolkata') {
  const handle = cleanGfgHandle(username);
  if (!handle) return { ok: false, skipped: true, message: 'No GeeksforGeeks username' };

  const today = getDateKey(new Date(), timeZone);
  let parsed = null;
  let lastError = null;

  // Attempt 1: GeeksforGeeks AuthAPI endpoint
  try {
    const apiUrl = `https://authapi.geeksforgeeks.org/api-get/user-profile-info/?handle=${encodeURIComponent(handle)}`;
    const res = await fetchWithTimeout(apiUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (res.ok) {
      const json = await res.json();
      const d = json?.data;
      if (d && (d.total_problems_solved !== undefined || d.score !== undefined)) {
        parsed = {
          totalSolved: extractGfgNumber(d.total_problems_solved),
          school: 0,
          basic: 0,
          easy: 0,
          medium: 0,
          hard: 0,
          codingScore: extractGfgNumber(d.score || d.overall_coding_score),
          streak: extractGfgNumber(d.pod_solved_current_streak || d.pod_solved_longest_streak),
        };
      }
    } else {
      lastError = `GFG API HTTP ${res.status}`;
    }
  } catch (err) {
    lastError = err.name === 'AbortError' ? 'GFG API timed out' : err.message;
  }

  // Attempt 2: Public profile HTML fallback
  if (!parsed) {
    const profileUrls = [
      `https://www.geeksforgeeks.org/profile/${encodeURIComponent(handle)}/`,
      `https://www.geeksforgeeks.org/user/${encodeURIComponent(handle)}/`,
    ];
    for (const url of profileUrls) {
      try {
        const res = await fetchWithTimeout(url, {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        if (res.ok) {
          const html = await res.text();
          const candidate = parseGfgProfileHtml(html);
          if (candidate) {
            parsed = candidate;
            break;
          }
          lastError = 'Profile layout changed or user not found';
        } else {
          lastError = `GFG profile HTTP ${res.status}`;
        }
      } catch (err) {
        lastError = err.name === 'AbortError' ? 'GFG profile timed out' : err.message;
      }
    }
  }

  if (!parsed) {
    return {
      ok: false,
      source: 'live',
      message: `GeeksforGeeks sync unavailable (${lastError || 'unknown error'}). Use +1 Log Solve anytime.`,
    };
  }

  // Track daily GFG progress using delta against the start-of-day baseline
  const calendar = { ...(existingGfg?.calendar || {}) };
  let lastKnownTotal = parsed.totalSolved;
  let lastKnownDateKey = today;
  let todaySolved = 0;

  if (existingGfg && typeof existingGfg.lastKnownTotal === 'number') {
    if (existingGfg.lastKnownDateKey === today) {
      const baseline = existingGfg.dayStartTotal ?? existingGfg.lastKnownTotal;
      todaySolved = Math.max(existingGfg.todaySolved || 0, parsed.totalSolved - baseline);
      lastKnownTotal = parsed.totalSolved;
      if (todaySolved > 0) calendar[today] = todaySolved;
      return {
        ok: true,
        source: 'live',
        message: 'Synced live from GeeksforGeeks',
        data: {
          ...parsed,
          school: parsed.school || existingGfg.school || 0,
          basic: parsed.basic || existingGfg.basic || 0,
          easy: parsed.easy || existingGfg.easy || 0,
          medium: parsed.medium || existingGfg.medium || 0,
          hard: parsed.hard || existingGfg.hard || 0,
          dayStartTotal: baseline,
          lastKnownTotal,
          lastKnownDateKey,
          todaySolved,
          calendar,
          recentSubmissions: existingGfg.recentSubmissions || [],
        },
      };
    } else {
      // New day: diff from previous day's total
      todaySolved = Math.max(0, parsed.totalSolved - existingGfg.lastKnownTotal);
      if (todaySolved > 0) calendar[today] = todaySolved;
      return {
        ok: true,
        source: 'live',
        message: 'Synced live from GeeksforGeeks',
        data: {
          ...parsed,
          dayStartTotal: existingGfg.lastKnownTotal,
          lastKnownTotal,
          lastKnownDateKey,
          todaySolved,
          calendar,
          recentSubmissions: existingGfg.recentSubmissions || [],
        },
      };
    }
  }

  return {
    ok: true,
    source: 'live',
    message: 'Synced live from GeeksforGeeks',
    data: {
      ...parsed,
      dayStartTotal: parsed.totalSolved,
      lastKnownTotal: parsed.totalSolved,
      lastKnownDateKey: today,
      todaySolved: 0,
      calendar,
      recentSubmissions: [],
    },
  };
}

export async function syncMemberLive(member, timeZone = 'Asia/Kolkata') {
  const [lcRes, gfgRes] = await Promise.all([
    fetchLeetCodeStats(member.leetcodeUsername, timeZone),
    fetchGfgStats(member.gfgUsername, member.gfg, timeZone),
  ]);

  const syncStatus = {
    leetcode: lcRes.skipped
      ? null
      : { ok: lcRes.ok, source: lcRes.source || 'live', message: lcRes.message, at: new Date().toISOString() },
    gfg: gfgRes.skipped
      ? null
      : { ok: gfgRes.ok, source: gfgRes.source || 'live', message: gfgRes.message, at: new Date().toISOString() },
  };

  if (lcRes.ok) {
    member.leetcode = lcRes.data;
    member.isDemo = false;
    const slugSet = new Set(Array.isArray(member.solvedSlugs) ? member.solvedSlugs : []);
    for (const s of lcRes.data?.recentSubmissions || []) {
      const slug = String(s.slug || '').toLowerCase().trim();
      if (slug) slugSet.add(slug);
    }
    member.solvedSlugs = Array.from(slugSet);
  }
  if (gfgRes.ok) {
    member.gfg = gfgRes.data;
    member.isDemo = false;
    const gfgSet = new Set(Array.isArray(member.gfgSolvedTitles) ? member.gfgSolvedTitles : []);
    for (const s of gfgRes.data?.recentSubmissions || []) {
      const t = String(s.title || '').toLowerCase().trim();
      if (t) gfgSet.add(t);
    }
    member.gfgSolvedTitles = Array.from(gfgSet);
  }

  member.lastSyncedAt = new Date().toISOString();
  member.syncStatus = syncStatus;

  return {
    id: member.id,
    name: member.name,
    leetcode: syncStatus.leetcode,
    gfg: syncStatus.gfg,
  };
}
