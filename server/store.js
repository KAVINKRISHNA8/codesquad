import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const STORE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(STORE_DIR, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

export function getDateKey(date = new Date(), timeZone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function buildDemoCalendar(daysPattern, timeZone) {
  const today = getDateKey(new Date(), timeZone);
  const cal = {};
  for (let i = 0; i < 90; i++) {
    const key = shiftDateKey(today, -i);
    const val = daysPattern(i);
    if (val > 0) cal[key] = val;
  }
  return cal;
}

export function createDemoData(timeZone = 'Asia/Kolkata') {
  const today = getDateKey(new Date(), timeZone);
  const yesterday = shiftDateKey(today, -1);
  const nowIso = new Date().toISOString();

  const members = [
    {
      id: 'demo-arjun',
      name: 'Arjun Nair',
      role: 'admin',
      color: '#10b981',
      leetcodeUsername: 'arjun_codes',
      gfgUsername: 'arjunnair_gfg',
      dailyGoalOverride: null,
      alertsEnabled: true,
      customNote: 'Grinding DP & Graphs daily',
      isDemo: true,
      lastSyncedAt: nowIso,
      syncStatus: {
        leetcode: { ok: true, source: 'demo', message: 'Sample demo data' },
        gfg: { ok: true, source: 'demo', message: 'Sample demo data' },
      },
      leetcode: {
        totalSolved: 384,
        easy: 152,
        medium: 186,
        hard: 46,
        ranking: 142830,
        streak: 19,
        totalActiveDays: 146,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 3;
          if (i < 19) return 1 + ((i * 3) % 3);
          return i % 4 === 0 ? 0 : 1 + (i % 3);
        }, timeZone),
        recentSubmissions: [
          { title: 'Longest Increasing Subsequence', difficulty: 'Medium', platform: 'leetcode', slug: 'longest-increasing-subsequence', timestamp: Date.now() - 45 * 60 * 1000 },
          { title: 'Trapping Rain Water', difficulty: 'Hard', platform: 'leetcode', slug: 'trapping-rain-water', timestamp: Date.now() - 2 * 60 * 60 * 1000 },
          { title: 'Valid Parentheses', difficulty: 'Easy', platform: 'leetcode', slug: 'valid-parentheses', timestamp: Date.now() - 4 * 60 * 60 * 1000 },
        ],
      },
      gfg: {
        totalSolved: 215,
        school: 18,
        basic: 36,
        easy: 78,
        medium: 69,
        hard: 14,
        codingScore: 642,
        streak: 14,
        todaySolved: 1,
        lastKnownTotal: 214,
        lastKnownDateKey: today,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 1;
          return i % 3 === 0 ? 2 : i % 2 === 0 ? 1 : 0;
        }, timeZone),
        recentSubmissions: [
          { title: 'Kadane\'s Algorithm', difficulty: 'Medium', platform: 'gfg', timestamp: Date.now() - 3 * 60 * 60 * 1000 },
        ],
      },
    },
    {
      id: 'demo-priya',
      name: 'Priya Menon',
      role: 'officer',
      color: '#6366f1',
      leetcodeUsername: 'priya_dev',
      gfgUsername: 'priyamenon',
      dailyGoalOverride: null,
      alertsEnabled: true,
      customNote: 'Targeting 500 LC before placements',
      isDemo: true,
      lastSyncedAt: nowIso,
      syncStatus: {
        leetcode: { ok: true, source: 'demo', message: 'Sample demo data' },
        gfg: { ok: true, source: 'demo', message: 'Sample demo data' },
      },
      leetcode: {
        totalSolved: 412,
        easy: 168,
        medium: 194,
        hard: 50,
        ranking: 118420,
        streak: 27,
        totalActiveDays: 168,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 2;
          if (i < 27) return 2 + (i % 2);
          return i % 5 === 0 ? 0 : 1 + (i % 2);
        }, timeZone),
        recentSubmissions: [
          { title: 'Course Schedule II', difficulty: 'Medium', platform: 'leetcode', slug: 'course-schedule-ii', timestamp: Date.now() - 90 * 60 * 1000 },
          { title: 'Merge Intervals', difficulty: 'Medium', platform: 'leetcode', slug: 'merge-intervals', timestamp: Date.now() - 5 * 60 * 60 * 1000 },
        ],
      },
      gfg: {
        totalSolved: 176,
        school: 12,
        basic: 28,
        easy: 64,
        medium: 58,
        hard: 14,
        codingScore: 538,
        streak: 9,
        todaySolved: 0,
        lastKnownTotal: 176,
        lastKnownDateKey: today,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 0;
          return i % 2 === 0 ? 1 : i % 5 === 0 ? 2 : 0;
        }, timeZone),
        recentSubmissions: [],
      },
    },
    {
      id: 'demo-rohan',
      name: 'Rohan Verma',
      role: 'user',
      color: '#f59e0b',
      leetcodeUsername: 'rohan_v',
      gfgUsername: 'rohanverma_dsa',
      dailyGoalOverride: null,
      alertsEnabled: true,
      customNote: 'Ping me after 8 PM if I slip!',
      isDemo: true,
      lastSyncedAt: nowIso,
      syncStatus: {
        leetcode: { ok: true, source: 'demo', message: 'Sample demo data' },
        gfg: { ok: true, source: 'demo', message: 'Sample demo data' },
      },
      leetcode: {
        totalSolved: 248,
        easy: 120,
        medium: 108,
        hard: 20,
        ranking: 312900,
        streak: 6,
        totalActiveDays: 94,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 1;
          if (i <= 6) return 1 + (i % 2);
          return i % 3 === 0 ? 0 : 1;
        }, timeZone),
        recentSubmissions: [
          { title: 'Binary Tree Level Order Traversal', difficulty: 'Medium', platform: 'leetcode', slug: 'binary-tree-level-order-traversal', timestamp: Date.now() - 6 * 60 * 60 * 1000 },
        ],
      },
      gfg: {
        totalSolved: 142,
        school: 20,
        basic: 30,
        easy: 52,
        medium: 34,
        hard: 6,
        codingScore: 394,
        streak: 4,
        todaySolved: 0,
        lastKnownTotal: 142,
        lastKnownDateKey: today,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 0;
          return i % 4 === 1 ? 2 : i % 3 === 0 ? 1 : 0;
        }, timeZone),
        recentSubmissions: [],
      },
    },
    {
      id: 'demo-sneha',
      name: 'Sneha Kulkarni',
      role: 'user',
      color: '#ec4899',
      leetcodeUsername: 'sneha_k',
      gfgUsername: 'snehakulkarni',
      dailyGoalOverride: null,
      alertsEnabled: true,
      customNote: 'Focusing on Trees & Sliding Window',
      isDemo: true,
      lastSyncedAt: nowIso,
      syncStatus: {
        leetcode: { ok: true, source: 'demo', message: 'Sample demo data' },
        gfg: { ok: true, source: 'demo', message: 'Sample demo data' },
      },
      leetcode: {
        totalSolved: 296,
        easy: 138,
        medium: 132,
        hard: 26,
        ranking: 238150,
        streak: 0,
        totalActiveDays: 112,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 0;
          if (i === 1) return 2;
          if (i < 12) return 1 + (i % 2);
          return i % 3 === 0 ? 0 : 1 + (i % 2);
        }, timeZone),
        recentSubmissions: [
          { title: 'Sliding Window Maximum', difficulty: 'Hard', platform: 'leetcode', slug: 'sliding-window-maximum', timestamp: Date.now() - 26 * 60 * 60 * 1000 },
        ],
      },
      gfg: {
        totalSolved: 188,
        school: 14,
        basic: 32,
        easy: 72,
        medium: 56,
        hard: 14,
        codingScore: 495,
        streak: 5,
        todaySolved: 0,
        lastKnownTotal: 188,
        lastKnownDateKey: yesterday,
        calendar: buildDemoCalendar((i) => {
          if (i === 0) return 0;
          return i % 2 === 1 ? 1 : 0;
        }, timeZone),
        recentSubmissions: [],
      },
    },
  ];

  const alerts = [
    {
      id: crypto.randomUUID(),
      type: 'warning',
      title: 'Sample Alert — Sneha hasn\'t logged a solve today',
      message: 'Sneha Kulkarni has 0/2 problems today. Daily goal resets at deadline.',
      memberIds: ['demo-sneha'],
      memberNames: ['Sneha Kulkarni'],
      dateKey: today,
      createdAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
      source: 'demo',
    },
    {
      id: crypto.randomUUID(),
      type: 'safe',
      title: 'Priya & Arjun hit today\'s goal!',
      message: 'Great consistency — both completed at least 2 problems today.',
      memberIds: ['demo-arjun', 'demo-priya'],
      memberNames: ['Arjun Nair', 'Priya Menon'],
      dateKey: today,
      createdAt: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
      source: 'demo',
    },
  ];

  return { members, alerts };
}

function defaultState() {
  const timeZone = 'Asia/Kolkata';
  const { members, alerts } = createDemoData(timeZone);
  return {
    settings: {
      squadName: 'CodeSquad',
      dailyGoal: 2,
      deadlineTime: '22:00',
      warningMinutesBefore: 180,
      timezone: timeZone,
      autoSyncMinutes: 30,
      browserAlertsEnabled: true,
      soundAlertsEnabled: true,
      webhookUrl: '',
      webhookEnabled: false,
      adminApprovalEmail: 'kavinkrishna2007@gmail.com',
      lastAutoSyncAt: null,
    },
    members,
    batches: [],
    groups: [],
    invites: [],
    dailyTasks: [],
    manualLogs: [],
    alerts,
    deliveredDedupeKeys: [],
    auth: {
      secret: crypto.randomBytes(32).toString('hex'),
      accounts: [],
      officerRequests: [],
      officerCredentials: [],
    },
  };
}

let cache = null;

export function loadDb() {
  if (cache) return cache;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      const fallback = defaultState();
      cache = {
        ...fallback,
        ...parsed,
        settings: { ...fallback.settings, ...(parsed.settings || {}) },
        members: Array.isArray(parsed.members) ? parsed.members : fallback.members,
        batches: Array.isArray(parsed.batches) ? parsed.batches : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        invites: Array.isArray(parsed.invites) ? parsed.invites : [],
        dailyTasks: Array.isArray(parsed.dailyTasks) ? parsed.dailyTasks : [],
        manualLogs: Array.isArray(parsed.manualLogs) ? parsed.manualLogs : [],
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        deliveredDedupeKeys: Array.isArray(parsed.deliveredDedupeKeys) ? parsed.deliveredDedupeKeys : [],
        auth:
          parsed.auth && typeof parsed.auth === 'object'
            ? {
                secret: parsed.auth.secret || fallback.auth.secret,
                accounts: Array.isArray(parsed.auth.accounts) ? parsed.auth.accounts : [],
                officerRequests: Array.isArray(parsed.auth.officerRequests) ? parsed.auth.officerRequests : [],
                officerCredentials: Array.isArray(parsed.auth.officerCredentials) ? parsed.auth.officerCredentials : [],
              }
            : fallback.auth,
      };
      return cache;
    }
  } catch (err) {
    console.error('[store] Failed to load db.json, initializing fresh state:', err.message);
  }
  cache = defaultState();
  saveDb(cache);
  return cache;
}

export function saveDb(data = cache) {
  cache = data;
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return cache;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
  return cache;
}

export function createEmptyMember({
  name,
  role = 'user',
  leetcodeUsername = '',
  gfgUsername = '',
  color = '#10b981',
  dailyGoalOverride = null,
  alertsEnabled = true,
  customNote = '',
}) {
  const safeRole = ['admin', 'officer', 'user'].includes(role) ? role : 'user';
  return {
    id: crypto.randomUUID(),
    name: String(name || '').trim(),
    role: safeRole,
    color,
    leetcodeUsername: String(leetcodeUsername || '').trim(),
    gfgUsername: String(gfgUsername || '').trim(),
    dailyGoalOverride: dailyGoalOverride ? Number(dailyGoalOverride) : null,
    alertsEnabled: alertsEnabled !== false,
    customNote: String(customNote || '').trim(),
    isDemo: false,
    lastSyncedAt: null,
    syncStatus: {
      leetcode: leetcodeUsername ? { ok: false, source: 'pending', message: 'Not synced yet' } : null,
      gfg: gfgUsername ? { ok: false, source: 'pending', message: 'Not synced yet' } : null,
    },
    leetcode: null,
    gfg: null,
  };
}
