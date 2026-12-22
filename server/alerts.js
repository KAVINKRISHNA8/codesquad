import crypto from 'node:crypto';
import { getDateKey, shiftDateKey, saveDb } from './store.js';
import { getAuthMeta, normalizeRole, PERMISSION_MATRIX } from './auth.js';

function getLocalClock(date = new Date(), timeZone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
    return { hour: get('hour') % 24, minute: get('minute'), second: get('second') };
  } catch {
    return { hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds() };
  }
}

export function getDeadlineInfo(settings, now = new Date()) {
  const timeZone = settings.timezone || 'Asia/Kolkata';
  const todayKey = getDateKey(now, timeZone);
  const clock = getLocalClock(now, timeZone);
  const nowMinutes = clock.hour * 60 + clock.minute + clock.second / 60;

  const [dlHour, dlMin] = String(settings.deadlineTime || '22:00')
    .split(':')
    .map((n) => Number(n) || 0);
  const deadlineMinutes = dlHour * 60 + dlMin;
  const warningLead = Math.max(15, Number(settings.warningMinutesBefore) || 180);

  const minutesRemaining = Math.round(deadlineMinutes - nowMinutes);
  const secondsRemaining = Math.round((deadlineMinutes - nowMinutes) * 60);
  const isPastDeadline = nowMinutes >= deadlineMinutes;
  const isWarningWindow = !isPastDeadline && nowMinutes >= deadlineMinutes - warningLead;

  return {
    todayKey,
    timeZone,
    deadlineTime: settings.deadlineTime || '22:00',
    warningMinutesBefore: warningLead,
    localTimeText: `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`,
    minutesRemaining,
    secondsRemaining,
    isWarningWindow,
    isPastDeadline,
  };
}

export function computeStreak(combinedCalendar, todayKey) {
  let start = todayKey;
  if (!combinedCalendar[todayKey] || combinedCalendar[todayKey] <= 0) {
    const yesterday = shiftDateKey(todayKey, -1);
    if (!combinedCalendar[yesterday] || combinedCalendar[yesterday] <= 0) return 0;
    start = yesterday;
  }
  let streak = 0;
  let cursor = start;
  for (let i = 0; i < 365; i++) {
    if ((combinedCalendar[cursor] || 0) > 0) {
      streak++;
      cursor = shiftDateKey(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function parseProblemLink(rawUrl = '') {
  const url = String(rawUrl || '').trim();
  let platform = 'other';
  let slug = '';
  let inferredTitle = '';

  if (/leetcode\.com/i.test(url)) {
    platform = 'leetcode';
    const m = url.match(/leetcode\.com\/problems\/([^/?#]+)/i);
    if (m) slug = m[1].toLowerCase().replace(/\/+$/, '');
  } else if (/geeksforgeeks\.org/i.test(url)) {
    platform = 'gfg';
    const m = url.match(/geeksforgeeks\.org\/(?:problems|batch\/[^/]+\/track\/[^/]+\/problem)\/([^/?#]+)/i);
    if (m) slug = m[1].toLowerCase();
  } else {
    try {
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      slug = (parts[parts.length - 1] || '').toLowerCase();
    } catch {
      slug = '';
    }
  }

  if (slug) {
    inferredTitle = slug
      .replace(/-\d+$/, '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ');
  }

  return { platform, slug, inferredTitle };
}

export function enrichState(db, viewer = null) {
  const settings = db.settings;
  const deadline = getDeadlineInfo(settings);
  const todayKey = deadline.todayKey;

  const logsByMember = {};
  for (const log of db.manualLogs || []) {
    if (!logsByMember[log.memberId]) logsByMember[log.memberId] = [];
    logsByMember[log.memberId].push(log);
  }

  // Map each memberId -> Set of batchIds (direct batch membership OR via a group in that batch)
  const memberBatchesMap = new Map();
  const addMemberBatch = (mId, bId) => {
    if (!mId || !bId) return;
    if (!memberBatchesMap.has(mId)) memberBatchesMap.set(mId, new Set());
    memberBatchesMap.get(mId).add(bId);
  };
  for (const b of db.batches || []) {
    for (const mId of b.memberIds || []) addMemberBatch(mId, b.id);
  }
  for (const g of db.groups || []) {
    if (g.batchId) {
      for (const mId of g.memberIds || []) addMemberBatch(mId, g.batchId);
    }
  }

  // All daily/multi-day tasks active today (General: batchId=null, plus per-Batch tasks)
  const isTaskActiveToday = (t) => {
    if (t.endDateKey) {
      const start = t.startDateKey || t.dateKey;
      return Boolean(start && todayKey >= start && todayKey <= t.endDateKey);
    }
    return t.dateKey === todayKey;
  };
  const todayTasksRaw = (db.dailyTasks || [])
    .filter(isTaskActiveToday)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));

  const getTasksForMember = (memberId) => {
    const mBatches = memberBatchesMap.get(memberId);
    if (mBatches && mBatches.size > 0) {
      return todayTasksRaw.filter((t) => t.batchId && mBatches.has(t.batchId));
    }
    return todayTasksRaw.filter((t) => !t.batchId);
  };

  const isProblemDoneByMember = (task, prob, member) => {
    const manualDone =
      Array.isArray(task.completions?.[prob.id]) && task.completions[prob.id].includes(member.id);
    const targetSlug = String(prob.slug || '').toLowerCase().trim();
    const lcSubs = member.leetcode?.recentSubmissions || [];
    const autoMatched =
      prob.platform === 'leetcode' &&
      targetSlug &&
      lcSubs.some((s) => String(s.slug || '').toLowerCase().trim() === targetSlug);
    return { done: manualDone || autoMatched, autoMatched };
  };

  const allMembers = (db.members || []).map((member) => {
    const memberLogs = logsByMember[member.id] || [];
    const combinedCalendar = {};

    const lcCal = member.leetcode?.calendar || {};
    const gfgCal = member.gfg?.calendar || {};

    for (const [k, v] of Object.entries(lcCal)) {
      combinedCalendar[k] = (combinedCalendar[k] || 0) + (Number(v) || 0);
    }
    for (const [k, v] of Object.entries(gfgCal)) {
      combinedCalendar[k] = (combinedCalendar[k] || 0) + (Number(v) || 0);
    }
    for (const log of memberLogs) {
      if (log.dateKey) {
        combinedCalendar[log.dateKey] = (combinedCalendar[log.dateKey] || 0) + 1;
      }
    }

    // Check assigned daily tasks applicable to this member (Batch-specific or General)
    const memberTasks = getTasksForMember(member.id);
    const completedTaskIds = [];
    const autoMatchedTaskIds = [];
    let tasksTotalCount = 0;

    for (const t of memberTasks) {
      for (const prob of t.problems || []) {
        tasksTotalCount++;
        const { done, autoMatched } = isProblemDoneByMember(t, prob, member);
        if (done) {
          completedTaskIds.push(`${t.id}:${prob.id}`);
          if (autoMatched) autoMatchedTaskIds.push(`${t.id}:${prob.id}`);
        }
      }
    }

    const tasksCompletedCount = completedTaskIds.length;
    const taskProgressPct = tasksTotalCount > 0 ? Math.round((tasksCompletedCount / tasksTotalCount) * 100) : null;

    // Count task completions toward today's calendar & progress if higher than raw synced counts
    const todayLeetCode = Number(lcCal[todayKey]) || 0;
    const todayGfg =
      Number(gfgCal[todayKey]) ||
      (member.gfg?.lastKnownDateKey === todayKey ? Number(member.gfg?.todaySolved) || 0 : 0);
    const todayManual = memberLogs.filter((l) => l.dateKey === todayKey).length;
    const rawTodayTotal = todayLeetCode + todayGfg + todayManual;
    const todayTotal = Math.max(rawTodayTotal, tasksCompletedCount);
    if (todayTotal > (combinedCalendar[todayKey] || 0)) {
      combinedCalendar[todayKey] = todayTotal;
    }

    const goal =
      tasksTotalCount > 0
        ? tasksTotalCount
        : Math.max(1, Number(member.dailyGoalOverride) || Number(settings.dailyGoal) || 1);
    const effectiveProgress = tasksTotalCount > 0 ? tasksCompletedCount : todayTotal;
    const remaining = Math.max(0, goal - effectiveProgress);

    let status = 'pending';
    if (effectiveProgress >= goal) {
      status = 'safe';
    } else if (effectiveProgress > 0) {
      status = deadline.isPastDeadline ? 'missed' : 'progress';
    } else if (deadline.isPastDeadline) {
      status = 'missed';
    } else if (deadline.isWarningWindow) {
      status = 'risk';
    } else {
      status = 'pending';
    }

    const derivedStreak = computeStreak(combinedCalendar, todayKey);
    const bestKnownStreak = Math.max(
      derivedStreak,
      todayTotal > 0 ? Math.max(member.leetcode?.streak || 0, member.gfg?.streak || 0) : 0
    );

    // Build last 30 days series for member
    const last30 = [];
    for (let i = 29; i >= 0; i--) {
      const dk = shiftDateKey(todayKey, -i);
      const lc = Number(lcCal[dk]) || 0;
      const gfg = Number(gfgCal[dk]) || 0;
      const man = memberLogs.filter((l) => l.dateKey === dk).length;
      last30.push({ dateKey: dk, lc, gfg, manual: man, total: lc + gfg + man });
    }

    // Build 84-day (12-week) heatmap
    const heatmap = [];
    for (let i = 83; i >= 0; i--) {
      const dk = shiftDateKey(todayKey, -i);
      heatmap.push({ dateKey: dk, count: Number(combinedCalendar[dk]) || 0 });
    }

    const totalLeetCode = Number(member.leetcode?.totalSolved) || 0;
    const totalGfg = Number(member.gfg?.totalSolved) || 0;
    const totalManual = memberLogs.length;

    return {
      ...member,
      role: normalizeRole(member.role),
      computed: {
        goal,
        todayLeetCode,
        todayGfg,
        todayManual,
        todayTotal,
        effectiveProgress,
        remaining,
        status,
        completedTaskIds,
        autoMatchedTaskIds,
        tasksCompletedCount,
        tasksTotalCount,
        taskProgressPct,
        streak: bestKnownStreak,
        combinedTotal: totalLeetCode + totalGfg + totalManual,
        totalLeetCode,
        totalGfg,
        totalManual,
        last30,
        heatmap,
        last7Total: last30.slice(-7).reduce((acc, d) => acc + d.total, 0),
        last30Total: last30.reduce((acc, d) => acc + d.total, 0),
        manualLogsToday: memberLogs.filter((l) => l.dateKey === todayKey),
      },
    };
  });

  const isAdminViewer = Boolean(viewer && viewer.role === 'admin');
  const isOfficerViewer = Boolean(viewer && viewer.role === 'officer');
  const viewerBatchIds =
    viewer?.memberId && memberBatchesMap.has(viewer.memberId)
      ? memberBatchesMap.get(viewer.memberId)
      : new Set();

  const isBatchVisibleToViewer = (b) => {
    if (isAdminViewer) return true;
    if (isOfficerViewer) {
      if (b.createdByAccountId && viewer.id && b.createdByAccountId === viewer.id) return true;
      if (b.createdByUsername && viewer.username && b.createdByUsername === viewer.username) return true;
      return viewerBatchIds.has(b.id);
    }
    return viewerBatchIds.has(b.id);
  };

  const visibleBatchIds = new Set(
    (db.batches || []).filter(isBatchVisibleToViewer).map((b) => b.id)
  );

  // Scope visible members:
  // - Admin sees everyone
  // - Officer sees themselves, members in Batches they created (or belong to), and unbatched members (so they can add them to a Batch)
  // - Users/Guests only see members in their own Batch(es) and unbatched members
  const members = allMembers.filter((m) => {
    if (isAdminViewer) return true;
    const mBatches = memberBatchesMap.get(m.id);
    if (!mBatches || mBatches.size === 0) return true;
    if (viewer?.memberId && m.id === viewer.memberId) return true;
    const allowedBatchSet = isOfficerViewer ? visibleBatchIds : viewerBatchIds;
    for (const bId of mBatches) {
      if (allowedBatchSet.has(bId)) return true;
    }
    return false;
  });

  // Sort leaderboard: today's safe status & solves first, then streak, then combined total
  const ranked = [...members].sort((a, b) => {
    if (b.computed.todayTotal !== a.computed.todayTotal) return b.computed.todayTotal - a.computed.todayTotal;
    if (b.computed.streak !== a.computed.streak) return b.computed.streak - a.computed.streak;
    return b.computed.combinedTotal - a.computed.combinedTotal;
  });

  // Squad-wide daily trend (last 30 days)
  const squadDaily = [];
  for (let i = 29; i >= 0; i--) {
    const dk = shiftDateKey(todayKey, -i);
    const point = { dateKey: dk, label: dk.slice(5), lc: 0, gfg: 0, manual: 0, total: 0 };
    for (const m of members) {
      const d = m.computed.last30[29 - i];
      point.lc += d.lc;
      point.gfg += d.gfg;
      point.manual += d.manual;
      point.total += d.total;
      point[m.id] = d.total;
    }
    squadDaily.push(point);
  }

  // Squad-wide 84-day heatmap
  const squadHeatmap = [];
  for (let i = 83; i >= 0; i--) {
    const dk = shiftDateKey(todayKey, -i);
    let count = 0;
    for (const m of members) count += m.computed.heatmap[83 - i]?.count || 0;
    squadHeatmap.push({ dateKey: dk, count });
  }

  // Recent combined activity feed
  const recentActivity = [];
  for (const m of members) {
    for (const s of m.leetcode?.recentSubmissions || []) {
      recentActivity.push({
        id: `lc-${m.id}-${s.slug || s.title}-${s.timestamp}`,
        memberId: m.id,
        memberName: m.name,
        memberColor: m.color,
        platform: 'leetcode',
        title: s.title,
        difficulty: s.difficulty,
        url: s.url || (s.slug ? `https://leetcode.com/problems/${s.slug}/` : null),
        timestamp: s.timestamp,
      });
    }
    for (const s of m.gfg?.recentSubmissions || []) {
      recentActivity.push({
        id: `gfg-${m.id}-${s.title}-${s.timestamp}`,
        memberId: m.id,
        memberName: m.name,
        memberColor: m.color,
        platform: 'gfg',
        title: s.title,
        difficulty: s.difficulty,
        url: s.url || null,
        timestamp: s.timestamp,
      });
    }
  }
  for (const log of db.manualLogs || []) {
    const m = members.find((x) => x.id === log.memberId);
    if (!m) continue;
    recentActivity.push({
      id: `manual-${log.id}`,
      logId: log.id,
      memberId: m.id,
      memberName: m.name,
      memberColor: m.color,
      platform: log.platform || 'other',
      title: log.title || 'Logged practice solve',
      difficulty: log.difficulty || 'Medium',
      isManual: true,
      timestamp: new Date(log.createdAt).getTime(),
    });
  }
  recentActivity.sort((a, b) => b.timestamp - a.timestamp);

  const safeCount = members.filter((m) => m.computed.status === 'safe').length;
  const progressCount = members.filter((m) => m.computed.status === 'progress').length;
  const riskCount = members.filter((m) => m.computed.status === 'risk' || m.computed.status === 'missed').length;
  const pendingCount = members.filter((m) => m.computed.status === 'pending').length;

  const summary = {
    totalMembers: members.length,
    safeCount,
    progressCount,
    riskCount,
    pendingCount,
    todayTotalSolves: members.reduce((sum, m) => sum + m.computed.todayTotal, 0),
    combinedAllTime: members.reduce((sum, m) => sum + m.computed.combinedTotal, 0),
    longestStreak: members.reduce((max, m) => Math.max(max, m.computed.streak), 0),
    hasDemoData: members.some((m) => m.isDemo),
  };

  const memberMap = new Map(members.map((m) => [m.id, m]));

  const groups = (db.groups || []).map((g) => {
    const groupMembers = (g.memberIds || []).map((id) => memberMap.get(id)).filter(Boolean);
    return {
      ...g,
      memberIds: groupMembers.map((m) => m.id),
      stats: {
        memberCount: groupMembers.length,
        safeCount: groupMembers.filter((m) => m.computed.status === 'safe').length,
        todayTotalSolves: groupMembers.reduce((s, m) => s + m.computed.todayTotal, 0),
        combinedAllTime: groupMembers.reduce((s, m) => s + m.computed.combinedTotal, 0),
      },
    };
  });

  const batches = (db.batches || [])
    .filter((b) => visibleBatchIds.has(b.id))
    .map((b) => {
      const childGroups = groups.filter((g) => g.batchId === b.id);
      const uniqueMemberIds = new Set();
      for (const mId of b.memberIds || []) {
        if (memberMap.has(mId)) uniqueMemberIds.add(mId);
      }
      for (const g of childGroups) {
        for (const mId of g.memberIds) uniqueMemberIds.add(mId);
      }
      const batchMembers = Array.from(uniqueMemberIds).map((id) => memberMap.get(id)).filter(Boolean);
      return {
        ...b,
        groupCount: childGroups.length,
        memberIds: Array.from(uniqueMemberIds),
        stats: {
          memberCount: batchMembers.length,
          safeCount: batchMembers.filter((m) => m.computed.status === 'safe').length,
          todayTotalSolves: batchMembers.reduce((s, m) => s + m.computed.todayTotal, 0),
          combinedAllTime: batchMembers.reduce((s, m) => s + m.computed.combinedTotal, 0),
        },
      };
    });

  const visibleGroups = groups.filter(
    (g) => isAdminViewer || !g.batchId || visibleBatchIds.has(g.batchId)
  );

  // Enrich all visible today's tasks (General + per-Batch)
  const enrichTask = (t) => {
    const scopeMembers = t.batchId
      ? members.filter((m) => memberBatchesMap.get(m.id)?.has(t.batchId))
      : members;
    const batchName = t.batchId
      ? (db.batches || []).find((b) => b.id === t.batchId)?.name || 'Batch'
      : null;

    const totalCount = (t.problems || []).length;
    const memberStatuses = scopeMembers.map((m) => {
      const solvedCount = (t.problems || []).filter((p) => isProblemDoneByMember(t, p, m).done).length;
      const status =
        totalCount > 0 && solvedCount >= totalCount
          ? 'done'
          : solvedCount > 0
          ? 'partial'
          : 'none';
      return {
        id: m.id,
        name: m.name,
        color: m.color,
        leetcodeUsername: m.leetcodeUsername || '',
        solvedCount,
        totalCount,
        status,
      };
    });

    return {
      ...t,
      batchName,
      dueTime: t.dueTime || null,
      durationDays: t.durationDays || 1,
      durationLabel: t.durationLabel || '1 Day',
      startDateKey: t.startDateKey || t.dateKey,
      endDateKey: t.endDateKey || t.dateKey,
      scopeMemberCount: scopeMembers.length,
      memberStatuses,
      problems: (t.problems || []).map((p) => {
        const completedBy = scopeMembers
          .filter((m) => isProblemDoneByMember(t, p, m).done)
          .map((m) => m.id);
        return {
          ...p,
          completedBy,
          completedCount: completedBy.length,
        };
      }),
      allCompletedCount: memberStatuses.filter((ms) => ms.status === 'done').length,
    };
  };

  const todayTasks = todayTasksRaw
    .filter((t) => {
      if (isAdminViewer) return true;
      if (isOfficerViewer) return !t.batchId || visibleBatchIds.has(t.batchId);
      if (viewerBatchIds.size > 0) return Boolean(t.batchId && viewerBatchIds.has(t.batchId));
      return !t.batchId;
    })
    .map(enrichTask);

  const todayTask = todayTasks[0] || null;

  const nowMs = Date.now();
  const contests = (db.contests || [])
    .filter((c) => {
      if (isAdminViewer) return true;
      if (isOfficerViewer) return !c.batchId || visibleBatchIds.has(c.batchId);
      if (viewerBatchIds.size > 0) return Boolean(c.batchId && viewerBatchIds.has(c.batchId));
      return !c.batchId;
    })
    .map((c) => {
      const scopeMembers = c.batchId
        ? members.filter((m) => memberBatchesMap.get(m.id)?.has(c.batchId))
        : members;
      const batchName = c.batchId
        ? (db.batches || []).find((b) => b.id === c.batchId)?.name || 'Batch'
        : null;
      const endsAtMs = new Date(c.endsAt).getTime();
      const secondsRemaining = Math.max(0, Math.floor((endsAtMs - nowMs) / 1000));
      const status = secondsRemaining > 0 ? 'live' : 'ended';
      const leaderboard = scopeMembers
        .map((m) => {
          const solvedIds = (c.problems || [])
            .filter((p) => {
              const slug = String(p.slug || '').toLowerCase().trim();
              const subs = m.leetcode?.recentSubmissions || [];
              return p.platform === 'leetcode' && slug && subs.some((s) => String(s.slug || '').toLowerCase().trim() === slug);
            })
            .map((p) => p.id);
          return {
            memberId: m.id,
            name: m.name,
            color: m.color,
            leetcodeUsername: m.leetcodeUsername || '',
            solvedIds,
            solvedCount: solvedIds.length,
            totalCount: (c.problems || []).length,
            todayTotal: m.computed.todayTotal,
          };
        })
        .sort((a, b) => {
          if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
          if (b.todayTotal !== a.todayTotal) return b.todayTotal - a.todayTotal;
          return a.name.localeCompare(b.name);
        });

      return {
        ...c,
        batchName,
        status,
        secondsRemaining,
        scopeMemberCount: scopeMembers.length,
        leaderboard,
      };
    });

  return {
    settings,
    deadline,
    summary,
    todayTask,
    todayTasks,
    contests,
    members: ranked,
    batches,
    groups: visibleGroups,
    squadDaily,
    squadHeatmap,
    recentActivity: recentActivity.slice(0, 30),
    alerts: (db.alerts || []).slice(0, 60),
    manualLogs: (db.manualLogs || []).slice(-100).reverse(),
    authMeta: getAuthMeta(db),
    permissionMatrix: PERMISSION_MATRIX,
  };
}

export async function dispatchWebhookIfEnabled(settings, alertEntry) {
  if (!settings.webhookEnabled || !settings.webhookUrl) return { sent: false };
  const url = String(settings.webhookUrl).trim();
  if (!/^https?:\/\//i.test(url)) return { sent: false, error: 'Invalid webhook URL' };

  try {
    const isDiscord = url.includes('discord.com/api/webhooks') || url.includes('discordapp.com/api/webhooks');
    const body = isDiscord
      ? { content: `**${alertEntry.title}**\n${alertEntry.message}` }
      : { text: `*${alertEntry.title}*\n${alertEntry.message}`, ...alertEntry };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, error: err.message };
  }
}

export async function recordAlert(db, { type, title, message, memberIds = [], memberNames = [], source = 'system', dedupeKey = null }) {
  const deadline = getDeadlineInfo(db.settings);
  if (dedupeKey && db.deliveredDedupeKeys.includes(dedupeKey)) {
    return null;
  }

  const entry = {
    id: crypto.randomUUID(),
    type,
    title,
    message,
    memberIds,
    memberNames,
    dateKey: deadline.todayKey,
    createdAt: new Date().toISOString(),
    source,
  };

  db.alerts.unshift(entry);
  if (db.alerts.length > 100) db.alerts = db.alerts.slice(0, 100);

  if (dedupeKey) {
    db.deliveredDedupeKeys.push(dedupeKey);
    if (db.deliveredDedupeKeys.length > 200) {
      db.deliveredDedupeKeys = db.deliveredDedupeKeys.slice(-200);
    }
  }

  const webhookResult = await dispatchWebhookIfEnabled(db.settings, entry);
  if (webhookResult.sent) entry.webhookDelivered = true;

  saveDb(db);
  return entry;
}

export async function evaluateScheduledAlerts(db) {
  const enriched = enrichState(db);
  const { deadline, members } = enriched;
  if (!members.length) return [];

  const atRisk = members.filter(
    (m) => m.alertsEnabled && m.computed.status !== 'safe' && m.computed.remaining > 0
  );
  if (!atRisk.length) return [];

  const created = [];

  if (deadline.isWarningWindow) {
    const dedupeKey = `${deadline.todayKey}:warning`;
    const names = atRisk.map((m) => m.name);
    const hrs = Math.floor(Math.max(0, deadline.minutesRemaining) / 60);
    const mins = Math.max(0, deadline.minutesRemaining) % 60;
    const timeLeft = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;

    const entry = await recordAlert(db, {
      type: 'warning',
      title: `Deadline in ${timeLeft} — ${atRisk.length} ${atRisk.length === 1 ? 'friend' : 'friends'} behind`,
      message: `${names.join(', ')} still ${atRisk.length === 1 ? 'needs' : 'need'} to finish today's daily goal before ${deadline.deadlineTime}.`,
      memberIds: atRisk.map((m) => m.id),
      memberNames: names,
      source: 'schedule',
      dedupeKey,
    });
    if (entry) created.push(entry);
  } else if (deadline.isPastDeadline) {
    const dedupeKey = `${deadline.todayKey}:missed`;
    const names = atRisk.map((m) => m.name);

    const entry = await recordAlert(db, {
      type: 'missed',
      title: `Daily deadline passed — ${atRisk.length} streak${atRisk.length === 1 ? '' : 's'} at risk`,
      message: `${names.join(', ')} missed the ${deadline.deadlineTime} target today. Log a quick solve to save the streak!`,
      memberIds: atRisk.map((m) => m.id),
      memberNames: names,
      source: 'schedule',
      dedupeKey,
    });
    if (entry) created.push(entry);
  }

  return created;
}
