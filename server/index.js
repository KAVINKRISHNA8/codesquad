import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, createEmptyMember, createDemoData, getDateKey } from './store.js';
import { syncMemberLive } from './fetchers.js';
import { enrichState, evaluateScheduledAlerts, recordAlert } from './alerts.js';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(SERVER_DIR, '..', 'dist');
const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(cors());
app.use(express.json());

// Initialize database
loadDb();

// Health check for deployment platforms (Render, Railway, Docker, Fly)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});

// Full enriched dashboard state
app.get('/api/state', (_req, res) => {
  const db = loadDb();
  res.json(enrichState(db));
});

// Add a new friend/member and attempt immediate live sync
app.post('/api/members', async (req, res) => {
  const { name, leetcodeUsername, gfgUsername, color, dailyGoalOverride, alertsEnabled, customNote } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (!String(leetcodeUsername || '').trim() && !String(gfgUsername || '').trim()) {
    return res.status(400).json({ error: 'Provide at least a LeetCode or GeeksforGeeks username' });
  }

  const db = loadDb();
  const member = createEmptyMember({
    name,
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

// Update member details
app.patch('/api/members/:id', (req, res) => {
  const db = loadDb();
  const member = db.members.find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const fields = ['name', 'leetcodeUsername', 'gfgUsername', 'color', 'alertsEnabled', 'customNote'];
  for (const key of fields) {
    if (req.body[key] !== undefined) {
      member[key] = typeof req.body[key] === 'string' ? req.body[key].trim() : req.body[key];
    }
  }
  if (req.body.dailyGoalOverride !== undefined) {
    const val = req.body.dailyGoalOverride;
    member.dailyGoalOverride = val === '' || val === null || Number(val) <= 0 ? null : Number(val);
  }

  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Remove member
app.delete('/api/members/:id', (req, res) => {
  const db = loadDb();
  const before = db.members.length;
  db.members = db.members.filter((m) => m.id !== req.params.id);
  if (db.members.length === before) return res.status(404).json({ error: 'Member not found' });
  db.manualLogs = db.manualLogs.filter((l) => l.memberId !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Sync single member live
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

// Add manual solve log (+1 Solve)
app.post('/api/logs', async (req, res) => {
  const { memberId, platform = 'leetcode', title = '', difficulty = 'Medium' } = req.body || {};
  const db = loadDb();
  const member = db.members.find((m) => m.id === memberId);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const todayKey = getDateKey(new Date(), db.settings.timezone);
  const log = {
    id: crypto.randomUUID(),
    memberId,
    platform: ['leetcode', 'gfg', 'other'].includes(platform) ? platform : 'other',
    title: String(title || '').trim() || `Solved a ${difficulty} problem on ${platform === 'gfg' ? 'GeeksforGeeks' : platform === 'leetcode' ? 'LeetCode' : 'Practice'}`,
    difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
    dateKey: todayKey,
    createdAt: new Date().toISOString(),
  };

  db.manualLogs.push(log);
  saveDb(db);

  // Check if this solve completed the member's daily goal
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

// Delete a manual solve log
app.delete('/api/logs/:id', (req, res) => {
  const db = loadDb();
  db.manualLogs = db.manualLogs.filter((l) => l.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Update squad settings & alert preferences
app.patch('/api/settings', async (req, res) => {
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

// Trigger manual nudge / alert
app.post('/api/alerts/trigger', async (req, res) => {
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
    source: 'manual',
  });

  res.status(201).json({ alert: entry, state: enrichState(db) });
});

// Clear alert history
app.post('/api/alerts/clear', (_req, res) => {
  const db = loadDb();
  db.alerts = [];
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Clear demo data so friends can add their own handles cleanly
app.post('/api/demo/clear', (_req, res) => {
  const db = loadDb();
  db.members = db.members.filter((m) => !m.isDemo);
  db.alerts = db.alerts.filter((a) => a.source !== 'demo');
  db.deliveredDedupeKeys = [];
  saveDb(db);
  res.json({ state: enrichState(db) });
});

// Restore sample demo data
app.post('/api/demo/restore', (_req, res) => {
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
