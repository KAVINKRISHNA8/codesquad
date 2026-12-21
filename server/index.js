import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, createEmptyMember, createDemoData, getDateKey } from './store.js';
import { syncMemberLive } from './fetchers.js';
import { enrichState, evaluateScheduledAlerts, recordAlert } from './alerts.js';
import {
  ensureAuthState,
  verifyPassword,
  hashPassword,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  sanitizeAccount,
  getAuthMeta,
  createAccountRecord,
  hasRole,
  normalizeRole,
  canEditMemberLog,
} from './auth.js';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(SERVER_DIR, '..', 'dist');
const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(cors());
app.use(express.json());

// Initialize database + auth state
const initialDb = loadDb();
ensureAuthState(initialDb);
saveDb(initialDb);

// Attach current user (if valid Bearer token provided)
app.use((req, _res, next) => {
  const db = loadDb();
  const token = extractBearerToken(req.headers.authorization);
  req.user = token ? verifySessionToken(db, token) : null;
  next();
});

function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: `Sign in required (${minRole} role or higher)` });
    }
    if (!hasRole(req.user.role, minRole)) {
      return res.status(403).json({ error: `Forbidden: requires ${minRole} role (you are ${req.user.role})` });
    }
    next();
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});

// Public enriched dashboard state (never includes auth secrets or password hashes)
app.get('/api/state', (_req, res) => {
  const db = loadDb();
  res.json(enrichState(db));
});

// ───────── AUTH & ROLE MANAGEMENT ─────────

app.get('/api/auth/me', (req, res) => {
  const db = loadDb();
  res.json({
    user: req.user || null,
    authMeta: getAuthMeta(db),
  });
});

// First-time Admin setup (allowed ONLY when no admin account exists yet)
app.post('/api/auth/setup-admin', (req, res) => {
  const db = loadDb();
  const authMeta = getAuthMeta(db);
  if (!authMeta.needsAdminSetup) {
    return res.status(403).json({ error: 'Admin account already exists. Please sign in.' });
  }
  const { username, displayName, password, memberId = null } = req.body || {};
  try {
    const account = createAccountRecord(db, {
      username,
      displayName,
      password,
      role: 'admin',
      memberId,
    });
    saveDb(db);
    const token = signSessionToken(db, account);
    res.status(201).json({
      token,
      user: sanitizeAccount(account),
      authMeta: getAuthMeta(db),
      state: enrichState(db),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Sign in with username + password
app.post('/api/auth/login', (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const { username, password } = req.body || {};
  const cleanUsername = String(username || '').trim().toLowerCase();
  const account = auth.accounts.find((a) => a.username === cleanUsername);
  if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const token = signSessionToken(db, account);
  res.json({
    token,
    user: sanitizeAccount(account),
    authMeta: getAuthMeta(db),
  });
});

// List all accounts (Admin only)
app.get('/api/auth/accounts', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  res.json({ accounts: auth.accounts.map(sanitizeAccount) });
});

// Create account with role (Admin only)
app.post('/api/auth/accounts', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const { username, displayName, password, role = 'user', memberId = null } = req.body || {};
  try {
    const account = createAccountRecord(db, { username, displayName, password, role, memberId });
    saveDb(db);
    res.status(201).json({
      account: sanitizeAccount(account),
      accounts: ensureAuthState(db).accounts.map(sanitizeAccount),
      state: enrichState(db),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update account role / displayName / linked member / password (Admin only)
app.patch('/api/auth/accounts/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const account = auth.accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });

  const { displayName, role, memberId, password } = req.body || {};
  if (role !== undefined) {
    const nextRole = normalizeRole(role);
    if (nextRole === 'admin' && account.role !== 'admin') {
      return res.status(403).json({ error: 'Only the sole owner (@kavin) can hold the Admin role' });
    }
    if (account.role === 'admin' && nextRole !== 'admin') {
      return res.status(400).json({ error: 'The sole Admin account cannot be demoted' });
    }
    account.role = nextRole;
  }
  if (typeof displayName === 'string' && displayName.trim()) {
    account.displayName = displayName.trim().slice(0, 48);
  }
  if (memberId !== undefined) {
    account.memberId = memberId || null;
  }
  if (password) {
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }
    const { salt, hash } = hashPassword(password);
    account.passwordSalt = salt;
    account.passwordHash = hash;
  }
  if (account.memberId) {
    const linked = db.members.find((m) => m.id === account.memberId);
    if (linked) linked.role = account.role;
  }
  saveDb(db);
  res.json({
    account: sanitizeAccount(account),
    accounts: auth.accounts.map(sanitizeAccount),
    state: enrichState(db),
  });
});

// Delete account (Admin only)
app.delete('/api/auth/accounts/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const target = auth.accounts.find((a) => a.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own active Admin account' });
  }
  const otherAdmins = auth.accounts.filter((a) => a.id !== target.id && a.role === 'admin');
  if (target.role === 'admin' && otherAdmins.length === 0) {
    return res.status(400).json({ error: 'Cannot delete the last Admin account' });
  }
  auth.accounts = auth.accounts.filter((a) => a.id !== req.params.id);
  saveDb(db);
  res.json({
    accounts: auth.accounts.map(sanitizeAccount),
    state: enrichState(db),
  });
});

// ───────── SQUAD MEMBERS ─────────

// Add friend (Officer or Admin)
app.post('/api/members', requireRole('officer'), async (req, res) => {
  const { name, role, leetcodeUsername, gfgUsername, color, dailyGoalOverride, alertsEnabled, customNote } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (!String(leetcodeUsername || '').trim() && !String(gfgUsername || '').trim()) {
    return res.status(400).json({ error: 'Provide at least a LeetCode or GeeksforGeeks username' });
  }

  // Only Admin can assign the admin role
  const requestedRole = normalizeRole(role);
  const safeRole = requestedRole === 'admin' && req.user.role !== 'admin' ? 'user' : requestedRole;

  const db = loadDb();
  const member = createEmptyMember({
    name,
    role: safeRole,
    leetcodeUsername,
    gfgUsername,
    color,
    dailyGoalOverride,
    alertsEnabled,
    customNote,
  });

  db.members.push(member);
  saveDb(db);

  let syncResult = null;
  try {
    syncResult = await syncMemberLive(member, db.settings.timezone);
    saveDb(db);
  } catch (err) {
    console.error('[api] Initial sync failed:', err.message);
  }

  res.status(201).json({
    memberId: member.id,
    syncResult,
    state: enrichState(db),
  });
});

// Update member details (Officer or Admin; only Admin can change roles to/from admin)
app.patch('/api/members/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  const member = db.members.find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const fields = ['name', 'leetcodeUsername', 'gfgUsername', 'color', 'alertsEnabled', 'customNote'];
  for (const key of fields) {
    if (req.body[key] !== undefined) {
      member[key] = typeof req.body[key] === 'string' ? req.body[key].trim() : req.body[key];
    }
  }
  if (req.body.role !== undefined) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin can change member roles' });
    }
    member.role = normalizeRole(req.body.role);
  }
  if (req.body.dailyGoalOverride !== undefined) {
    const val = req.body.dailyGoalOverride;
    member.dailyGoalOverride = val === '' || val === null || Number(val) <= 0 ? null : Number(val);
  }

  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Remove member (Admin only)
app.delete('/api/members/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const before = db.members.length;
  db.members = db.members.filter((m) => m.id !== req.params.id);
  if (db.members.length === before) return res.status(404).json({ error: 'Member not found' });
  db.manualLogs = db.manualLogs.filter((l) => l.memberId !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Sync single member live (User, Officer, or Admin — public friendly too)
app.post('/api/members/:id/sync', async (req, res) => {
  const db = loadDb();
  const member = db.members.find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const result = await syncMemberLive(member, db.settings.timezone);
  saveDb(db);
  await evaluateScheduledAlerts(db);
  res.json({ result, state: enrichState(db) });
});

// Sync all members live
app.post('/api/sync', async (_req, res) => {
  const db = loadDb();
  const results = [];
  for (const member of db.members) {
    if (member.isDemo && !member.leetcodeUsername && !member.gfgUsername) continue;
    try {
      const r = await syncMemberLive(member, db.settings.timezone);
      results.push(r);
    } catch (err) {
      results.push({ id: member.id, name: member.name, error: err.message });
    }
  }
  db.settings.lastAutoSyncAt = new Date().toISOString();
  saveDb(db);
  await evaluateScheduledAlerts(db);
  res.json({ results, state: enrichState(db) });
});

// Add manual solve log (User for own linked member, Officer/Admin for anyone)
app.post('/api/logs', requireRole('user'), async (req, res) => {
  const { memberId, platform = 'leetcode', title = '', difficulty = 'Medium' } = req.body || {};
  if (!canEditMemberLog(req.user, memberId)) {
    return res.status(403).json({
      error: req.user.memberId
        ? 'Users can only log solves for their own linked profile'
        : 'Link this User account to a member card (or ask an Officer/Admin)',
    });
  }

  const db = loadDb();
  const member = db.members.find((m) => m.id === memberId);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const todayKey = getDateKey(new Date(), db.settings.timezone);
  const log = {
    id: crypto.randomUUID(),
    memberId,
    createdByAccountId: req.user.id,
    platform: ['leetcode', 'gfg', 'other'].includes(platform) ? platform : 'other',
    title: String(title || '').trim() || `Solved a ${difficulty} problem on ${platform === 'gfg' ? 'GeeksforGeeks' : platform === 'leetcode' ? 'LeetCode' : 'Practice'}`,
    difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
    dateKey: todayKey,
    createdAt: new Date().toISOString(),
  };

  db.manualLogs.push(log);
  saveDb(db);

  const enriched = enrichState(db);
  const updatedMember = enriched.members.find((m) => m.id === memberId);
  if (updatedMember && updatedMember.computed.todayTotal === updatedMember.computed.goal) {
    await recordAlert(db, {
      type: 'safe',
      title: `${member.name} hit today's goal!`,
      message: `${member.name} completed ${updatedMember.computed.todayTotal}/${updatedMember.computed.goal} problems today.`,
      memberIds: [member.id],
      memberNames: [member.name],
      source: 'goal',
      dedupeKey: `${todayKey}:goal:${member.id}`,
    });
  }

  res.status(201).json({ log, state: enrichState(db) });
});

// Delete a manual solve log (Owner User or Officer/Admin)
app.delete('/api/logs/:id', requireRole('user'), (req, res) => {
  const db = loadDb();
  const log = db.manualLogs.find((l) => l.id === req.params.id);
  if (!log) return res.status(404).json({ error: 'Log not found' });
  if (!hasRole(req.user.role, 'officer') && log.createdByAccountId !== req.user.id && log.memberId !== req.user.memberId) {
    return res.status(403).json({ error: 'Only Officers/Admins or the log owner can delete this log' });
  }
  db.manualLogs = db.manualLogs.filter((l) => l.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Update squad settings & alert preferences (Admin only)
app.patch('/api/settings', requireRole('admin'), async (req, res) => {
  const db = loadDb();
  const s = db.settings;
  const body = req.body || {};

  if (typeof body.squadName === 'string' && body.squadName.trim()) s.squadName = body.squadName.trim().slice(0, 48);
  if (body.dailyGoal !== undefined) s.dailyGoal = Math.min(20, Math.max(1, Number(body.dailyGoal) || 1));
  if (typeof body.deadlineTime === 'string' && /^\d{2}:\d{2}$/.test(body.deadlineTime)) s.deadlineTime = body.deadlineTime;
  if (body.warningMinutesBefore !== undefined) s.warningMinutesBefore = Math.min(720, Math.max(15, Number(body.warningMinutesBefore) || 180));
  if (typeof body.timezone === 'string' && body.timezone.trim()) s.timezone = body.timezone.trim();
  if (body.autoSyncMinutes !== undefined) s.autoSyncMinutes = Math.min(240, Math.max(5, Number(body.autoSyncMinutes) || 30));
  if (typeof body.browserAlertsEnabled === 'boolean') s.browserAlertsEnabled = body.browserAlertsEnabled;
  if (typeof body.soundAlertsEnabled === 'boolean') s.soundAlertsEnabled = body.soundAlertsEnabled;
  if (typeof body.webhookUrl === 'string') s.webhookUrl = body.webhookUrl.trim();
  if (typeof body.webhookEnabled === 'boolean') s.webhookEnabled = body.webhookEnabled;

  saveDb(db);
  await evaluateScheduledAlerts(db);
  res.json({ state: enrichState(db) });
});

// Trigger manual nudge / alert (Officer or Admin)
app.post('/api/alerts/trigger', requireRole('officer'), async (req, res) => {
  const { memberId = null, message = '' } = req.body || {};
  const db = loadDb();
  const enriched = enrichState(db);

  let targets = [];
  if (memberId) {
    const found = enriched.members.find((m) => m.id === memberId);
    if (!found) return res.status(404).json({ error: 'Member not found' });
    targets = [found];
  } else {
    targets = enriched.members.filter((m) => m.computed.status !== 'safe');
    if (!targets.length) targets = enriched.members;
  }

  const names = targets.map((m) => m.name);
  const title = memberId
    ? `Reminder sent to ${names[0]}`
    : `Squad nudge sent (${names.length} ${names.length === 1 ? 'member' : 'members'})`;
  const finalMsg =
    String(message || '').trim() ||
    `${names.join(', ')} — time to knock out today's LeetCode / GeeksforGeeks problem before ${enriched.deadline.deadlineTime}!`;

  const entry = await recordAlert(db, {
    type: 'nudge',
    title,
    message: finalMsg,
    memberIds: targets.map((m) => m.id),
    memberNames: names,
    source: req.user.username,
  });

  res.status(201).json({ alert: entry, state: enrichState(db) });
});

// Clear alert history (Admin only)
app.post('/api/alerts/clear', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  db.alerts = [];
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Clear demo data (Admin only)
app.post('/api/demo/clear', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  db.members = db.members.filter((m) => !m.isDemo);
  db.alerts = db.alerts.filter((a) => a.source !== 'demo');
  db.deliveredDedupeKeys = [];
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Restore sample demo data (Admin only)
app.post('/api/demo/restore', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  const { members, alerts } = createDemoData(db.settings.timezone);
  const existingIds = new Set(db.members.map((m) => m.id));
  for (const m of members) {
    if (!existingIds.has(m.id)) db.members.push(m);
  }
  db.alerts = [...alerts, ...db.alerts].slice(0, 100);
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Serve built frontend in production
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('CodeSquad API is running. Run "npm run build" or "npm run dev" to launch the frontend.');
  });
}

// Background scheduler: check alerts every 60s
setInterval(async () => {
  try {
    const db = loadDb();
    await evaluateScheduledAlerts(db);
  } catch (err) {
    console.error('[alerts] Scheduled check error:', err.message);
  }
}, 60 * 1000);

// Background auto-sync for non-demo members
setInterval(async () => {
  try {
    const db = loadDb();
    const intervalMs = Math.max(5, Number(db.settings.autoSyncMinutes) || 30) * 60 * 1000;
    const last = db.settings.lastAutoSyncAt ? new Date(db.settings.lastAutoSyncAt).getTime() : 0;
    if (Date.now() - last < intervalMs) return;

    const realMembers = db.members.filter((m) => !m.isDemo);
    if (!realMembers.length) return;
    for (const m of realMembers) {
      await syncMemberLive(m, db.settings.timezone);
    }
    db.settings.lastAutoSyncAt = new Date().toISOString();
    saveDb(db);
    await evaluateScheduledAlerts(db);
  } catch (err) {
    console.error('[sync] Auto-sync error:', err.message);
  }
}, 5 * 60 * 1000);

app.listen(PORT, () => {
  console.log(`CodeSquad server listening on http://localhost:${PORT}`);
});
