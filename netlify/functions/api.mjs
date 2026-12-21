import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { createDemoData, createEmptyMember, getDateKey } from '../../server/store.js';
import { syncMemberLive } from '../../server/fetchers.js';
import { enrichState, evaluateScheduledAlerts, recordAlert } from '../../server/alerts.js';

const STATE_KEY = 'db-v1';

function buildInitialState() {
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
      lastAutoSyncAt: null,
    },
    members,
    manualLogs: [],
    alerts,
    deliveredDedupeKeys: [],
  };
}

function openStore(context) {
  const deployCtx = context?.deploy?.context;
  const storeName = deployCtx === 'production' ? 'codesquad-prod' : 'codesquad-preview';
  return getStore({ name: storeName, consistency: 'strong' });
}

async function readDb(store) {
  try {
    const existing = await store.get(STATE_KEY, { type: 'json' });
    if (existing && typeof existing === 'object') {
      const fallback = buildInitialState();
      return {
        ...fallback,
        ...existing,
        settings: { ...fallback.settings, ...(existing.settings || {}) },
        members: Array.isArray(existing.members) ? existing.members : fallback.members,
        manualLogs: Array.isArray(existing.manualLogs) ? existing.manualLogs : [],
        alerts: Array.isArray(existing.alerts) ? existing.alerts : [],
        deliveredDedupeKeys: Array.isArray(existing.deliveredDedupeKeys) ? existing.deliveredDedupeKeys : [],
      };
    }
  } catch (err) {
    console.error('[netlify-api] Failed to read blob state:', err?.message);
  }
  const initial = buildInitialState();
  await store.setJSON(STATE_KEY, initial);
  return initial;
}

async function writeDb(store, db) {
  await store.setJSON(STATE_KEY, db);
}

async function parseBody(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export default async (req, context) => {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  // Health check (no blob roundtrip needed)
  if (pathname === '/api/health' && method === 'GET') {
    return Response.json({
      ok: true,
      platform: 'netlify',
      time: new Date().toISOString(),
    });
  }

  const store = openStore(context);
  const db = await readDb(store);

  try {
    // GET /api/state
    if (pathname === '/api/state' && method === 'GET') {
      return Response.json(enrichState(db));
    }

    // POST /api/members
    if (pathname === '/api/members' && method === 'POST') {
      const body = await parseBody(req);
      const { name, leetcodeUsername, gfgUsername, color, dailyGoalOverride, alertsEnabled, customNote } = body;
      if (!name || !String(name).trim()) {
        return Response.json({ error: 'Name is required' }, { status: 400 });
      }
      if (!String(leetcodeUsername || '').trim() && !String(gfgUsername || '').trim()) {
        return Response.json({ error: 'Provide at least a LeetCode or GeeksforGeeks username' }, { status: 400 });
      }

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

      let syncResult = null;
      try {
        syncResult = await syncMemberLive(member, db.settings.timezone);
      } catch (err) {
        console.error('[netlify-api] Initial sync failed:', err?.message);
      }

      await writeDb(store, db);
      return Response.json({ memberId: member.id, syncResult, state: enrichState(db) }, { status: 201 });
    }

    // PATCH /api/members/:id
    const memberMatch = pathname.match(/^\/api\/members\/([^/]+)$/);
    if (memberMatch && method === 'PATCH') {
      const id = decodeURIComponent(memberMatch[1]);
      const member = db.members.find((m) => m.id === id);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const body = await parseBody(req);
      const fields = ['name', 'leetcodeUsername', 'gfgUsername', 'color', 'alertsEnabled', 'customNote'];
      for (const key of fields) {
        if (body[key] !== undefined) {
          member[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
        }
      }
      if (body.dailyGoalOverride !== undefined) {
        const val = body.dailyGoalOverride;
        member.dailyGoalOverride = val === '' || val === null || Number(val) <= 0 ? null : Number(val);
      }

      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // DELETE /api/members/:id
    if (memberMatch && method === 'DELETE') {
      const id = decodeURIComponent(memberMatch[1]);
      const before = db.members.length;
      db.members = db.members.filter((m) => m.id !== id);
      if (db.members.length === before) return Response.json({ error: 'Member not found' }, { status: 404 });
      db.manualLogs = db.manualLogs.filter((l) => l.memberId !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // POST /api/members/:id/sync
    const syncMemberMatch = pathname.match(/^\/api\/members\/([^/]+)\/sync$/);
    if (syncMemberMatch && method === 'POST') {
      const id = decodeURIComponent(syncMemberMatch[1]);
      const member = db.members.find((m) => m.id === id);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const result = await syncMemberLive(member, db.settings.timezone);
      await evaluateScheduledAlerts(db);
      await writeDb(store, db);
      return Response.json({ result, state: enrichState(db) });
    }

    // POST /api/sync
    if (pathname === '/api/sync' && method === 'POST') {
      const results = [];
      for (const member of db.members) {
        if (member.isDemo && !member.leetcodeUsername && !member.gfgUsername) continue;
        try {
          const r = await syncMemberLive(member, db.settings.timezone);
          results.push(r);
        } catch (err) {
          results.push({ id: member.id, name: member.name, error: err?.message });
        }
      }
      db.settings.lastAutoSyncAt = new Date().toISOString();
      await evaluateScheduledAlerts(db);
      await writeDb(store, db);
      return Response.json({ results, state: enrichState(db) });
    }

    // POST /api/logs
    if (pathname === '/api/logs' && method === 'POST') {
      const body = await parseBody(req);
      const { memberId, platform = 'leetcode', title = '', difficulty = 'Medium' } = body;
      const member = db.members.find((m) => m.id === memberId);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const todayKey = getDateKey(new Date(), db.settings.timezone);
      const log = {
        id: crypto.randomUUID(),
        memberId,
        platform: ['leetcode', 'gfg', 'other'].includes(platform) ? platform : 'other',
        title:
          String(title || '').trim() ||
          `Solved a ${difficulty} problem on ${
            platform === 'gfg' ? 'GeeksforGeeks' : platform === 'leetcode' ? 'LeetCode' : 'Practice'
          }`,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
        dateKey: todayKey,
        createdAt: new Date().toISOString(),
      };
      db.manualLogs.push(log);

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

      await writeDb(store, db);
      return Response.json({ log, state: enrichState(db) }, { status: 201 });
    }

    // DELETE /api/logs/:id
    const logMatch = pathname.match(/^\/api\/logs\/([^/]+)$/);
    if (logMatch && method === 'DELETE') {
      const id = decodeURIComponent(logMatch[1]);
      db.manualLogs = db.manualLogs.filter((l) => l.id !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // PATCH /api/settings
    if (pathname === '/api/settings' && method === 'PATCH') {
      const body = await parseBody(req);
      const s = db.settings;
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

      await evaluateScheduledAlerts(db);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // POST /api/alerts/trigger
    if (pathname === '/api/alerts/trigger' && method === 'POST') {
      const body = await parseBody(req);
      const { memberId = null, message = '' } = body;
      const enriched = enrichState(db);

      let targets = [];
      if (memberId) {
        const found = enriched.members.find((m) => m.id === memberId);
        if (!found) return Response.json({ error: 'Member not found' }, { status: 404 });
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

      await writeDb(store, db);
      return Response.json({ alert: entry, state: enrichState(db) }, { status: 201 });
    }

    // POST /api/alerts/clear
    if (pathname === '/api/alerts/clear' && method === 'POST') {
      db.alerts = [];
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // POST /api/demo/clear
    if (pathname === '/api/demo/clear' && method === 'POST') {
      db.members = db.members.filter((m) => !m.isDemo);
      db.alerts = db.alerts.filter((a) => a.source !== 'demo');
      db.deliveredDedupeKeys = [];
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    // POST /api/demo/restore
    if (pathname === '/api/demo/restore' && method === 'POST') {
      const { members, alerts } = createDemoData(db.settings.timezone);
      const existingIds = new Set(db.members.map((m) => m.id));
      for (const m of members) {
        if (!existingIds.has(m.id)) db.members.push(m);
      }
      db.alerts = [...alerts, ...db.alerts].slice(0, 100);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db) });
    }

    return Response.json({ error: `Not found: ${method} ${pathname}` }, { status: 404 });
  } catch (err) {
    console.error('[netlify-api] Unhandled error:', err);
    return Response.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
};

export const config = {
  path: '/api/*',
};
