import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, createEmptyMember, createDemoData, getDateKey } from './store.js';
import { syncMemberLive, cleanLeetCodeHandle, cleanGfgHandle } from './fetchers.js';
import { enrichState, evaluateScheduledAlerts, recordAlert, parseProblemLink } from './alerts.js';
import {
  ensureAuthState,
  verifyPassword,
  hashPassword,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  sanitizeAccount,
  getAuthMeta,
  getApprovalEmail,
  createAccountRecord,
  createOfficerRequest,
  issueOfficerCredential,
  findMatchingIssuedCredential,
  sanitizeCredentialForAdmin,
  issueCompanyCredential,
  redeemCompanyCredential,
  sanitizeOfficerRequestForAdmin,
  resolveOfficerRequestRecord,
  sendOfficerApprovalEmail,
  renderApprovalHtmlPage,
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

const initialDb = loadDb();
ensureAuthState(initialDb);
saveDb(initialDb);

app.use((req, _res, next) => {
  const db = loadDb();
  const token = extractBearerToken(req.headers.authorization);
  req.user = token ? verifySessionToken(db, token) : null;
  next();
});

function getSiteUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});

app.get('/api/state', (req, res) => {
  const db = loadDb();
  res.json(enrichState(db, req.user));
});

// ───────── AUTH & OFFICER EMAIL APPROVAL ─────────

app.get('/api/auth/me', (req, res) => {
  const db = loadDb();
  res.json({ user: req.user || null, authMeta: getAuthMeta(db) });
});

app.post('/api/auth/setup-admin', (req, res) => {
  const db = loadDb();
  const authMeta = getAuthMeta(db);
  if (!authMeta.needsAdminSetup) {
    return res.status(403).json({ error: 'Admin account already exists. Please sign in.' });
  }
  const { username, displayName, password, memberId = null } = req.body || {};
  try {
    const account = createAccountRecord(db, { username, displayName, password, role: 'admin', memberId });
    saveDb(db);
    const token = signSessionToken(db, account);
    res.status(201).json({
      token,
      user: sanitizeAccount(account),
      authMeta: getAuthMeta(db),
      state: enrichState(db, account),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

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
  res.json({ token, user: sanitizeAccount(account), authMeta: getAuthMeta(db) });
});

// Public self-signup — strictly locked to the "user" role, requires valid LeetCode ID!
app.post('/api/auth/register', async (req, res) => {
  const db = loadDb();
  const { username, displayName, password, leetcodeUsername = '', gfgUsername = '' } = req.body || {};
  const cleanName = String(displayName || username || '').trim();
  const lc = cleanLeetCodeHandle(leetcodeUsername);
  const gfg = cleanGfgHandle(gfgUsername);

  if (!lc) {
    return res.status(400).json({
      error: 'Please enter your LeetCode username (or profile URL) to link your account.',
    });
  }

  try {
    const linkedMember = createEmptyMember({
      name: cleanName,
      role: 'user',
      leetcodeUsername: lc,
      gfgUsername: gfg,
      color: ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'][db.members.length % 6],
    });

    const syncResult = await syncMemberLive(linkedMember, db.settings.timezone);
    if (!syncResult.leetcode?.ok) {
      return res.status(400).json({
        error: syncResult.leetcode?.message || `Could not verify LeetCode user "${lc}". Check your username and try again.`,
      });
    }

    const account = createAccountRecord(db, {
      username,
      displayName: cleanName,
      password,
      role: 'user', // HARDCODED: public signups can NEVER become officer or admin
      memberId: linkedMember.id,
    });

    db.members.push(linkedMember);
    saveDb(db);
    const token = signSessionToken(db, account);
    res.status(201).json({
      token,
      user: sanitizeAccount(account),
      syncResult,
      authMeta: getAuthMeta(db),
      state: enrichState(db, account),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Self-service: any signed-in user links/updates their own LeetCode (& optional GFG) account
app.post('/api/auth/me/link-leetcode', requireRole('user'), async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const account = auth.accounts.find((a) => a.id === req.user.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });

  const lc = cleanLeetCodeHandle(req.body?.leetcodeUsername);
  const gfg = cleanGfgHandle(req.body?.gfgUsername);
  const displayName = String(req.body?.displayName || account.displayName || account.username).trim();

  if (!lc) {
    return res.status(400).json({
      error: 'Please enter a valid LeetCode username or profile URL (e.g. leetcode.com/u/yourname/).',
    });
  }

  let member = account.memberId ? db.members.find((m) => m.id === account.memberId) : null;
  const createdNew = !member;

  if (!member) {
    member = createEmptyMember({
      name: displayName,
      role: account.role,
      leetcodeUsername: lc,
      gfgUsername: gfg,
      color: ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'][db.members.length % 6],
    });
  } else {
    member.leetcodeUsername = lc;
    if (req.body?.gfgUsername !== undefined) member.gfgUsername = gfg;
    if (displayName) member.name = displayName;
    member.role = account.role;
  }

  const syncResult = await syncMemberLive(member, db.settings.timezone);
  if (!syncResult.leetcode?.ok) {
    return res.status(400).json({
      error: syncResult.leetcode?.message || `Could not find LeetCode user "${lc}". Check spelling and try again.`,
    });
  }

  if (createdNew) {
    db.members.push(member);
    account.memberId = member.id;
  }

  saveDb(db);
  res.json({
    ok: true,
    user: sanitizeAccount(account),
    memberId: member.id,
    syncResult,
    state: enrichState(db, account),
  });
});

// Admin: list issued Officer credentials (masked hints only)
app.get('/api/auth/officer-credentials', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  res.json({
    credentials: auth.officerCredentials.map(sanitizeCredentialForAdmin),
  });
});

// Admin: issue a new one-time Officer credential (auto or custom code)
app.post('/api/auth/officer-credentials', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const { intendedFor = '', note = '', customCode = '', ttlDays = 7 } = req.body || {};
  try {
    const { credential, rawCode } = issueOfficerCredential(db, {
      issuedBy: req.user.username,
      intendedFor,
      note,
      customCode,
      ttlDays,
    });
    saveDb(db);
    res.status(201).json({
      rawCode, // returned ONCE to Admin so they can share it privately
      credential: sanitizeCredentialForAdmin(credential),
      credentials: ensureAuthState(db).officerCredentials.map(sanitizeCredentialForAdmin),
      state: enrichState(db, req.user),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Admin: revoke an issued Officer credential
app.delete('/api/auth/officer-credentials/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const cred = auth.officerCredentials.find((c) => c.id === req.params.id);
  if (!cred) return res.status(404).json({ error: 'Credential not found' });
  if (cred.status === 'issued') {
    cred.status = 'revoked';
    cred.resolvedAt = new Date().toISOString();
  } else {
    auth.officerCredentials = auth.officerCredentials.filter((c) => c.id !== req.params.id);
  }
  saveDb(db);
  res.json({
    credentials: auth.officerCredentials.map(sanitizeCredentialForAdmin),
    state: enrichState(db, req.user),
  });
});

// Admin: list / issue / revoke Company Roadmap credentials
app.get('/api/auth/company-credentials', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  res.json({
    credentials: auth.companyCredentials.map(sanitizeCredentialForAdmin),
  });
});

app.post('/api/auth/company-credentials', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const { intendedFor = '', note = '', customCode = '', ttlDays = 30 } = req.body || {};
  try {
    const { credential, rawCode } = issueCompanyCredential(db, {
      issuedBy: req.user.username,
      intendedFor,
      note,
      customCode,
      ttlDays,
    });
    saveDb(db);
    res.status(201).json({
      rawCode,
      credential: sanitizeCredentialForAdmin(credential),
      credentials: ensureAuthState(db).companyCredentials.map(sanitizeCredentialForAdmin),
      state: enrichState(db, req.user),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/auth/company-credentials/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const cred = auth.companyCredentials.find((c) => c.id === req.params.id);
  if (!cred) return res.status(404).json({ error: 'Credential not found' });
  if (cred.status === 'issued') {
    cred.status = 'revoked';
    cred.resolvedAt = new Date().toISOString();
  } else {
    auth.companyCredentials = auth.companyCredentials.filter((c) => c.id !== req.params.id);
  }
  saveDb(db);
  res.json({
    credentials: auth.companyCredentials.map(sanitizeCredentialForAdmin),
    state: enrichState(db, req.user),
  });
});

app.post('/api/auth/company-credentials/redeem', requireRole('user'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const account = auth.accounts.find((a) => a.id === req.user.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  try {
    const { credentialCode } = req.body || {};
    const result = redeemCompanyCredential(db, account, credentialCode);
    saveDb(db);
    res.json({
      user: result.account,
      state: enrichState(db, result.account),
    });
  } catch (err) {
    res.status(403).json({ error: err.message });
  }
});

// Redeem Admin-issued Officer credential -> sends verification email to Admin -> Admin verifies -> appointed!
app.post('/api/auth/officer-credentials/redeem', async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const { credentialCode, username, displayName, password, reason = '' } = req.body || {};
  const cred = findMatchingIssuedCredential(db, credentialCode);
  if (!cred) {
    return res.status(403).json({
      error: 'Invalid, expired, or already-used Officer credential. Ask the Admin (@kavin) for a valid credential.',
    });
  }

  let account = req.user ? auth.accounts.find((a) => a.id === req.user.id) : null;
  let newToken = null;
  try {
    if (!account) {
      account = createAccountRecord(db, {
        username,
        displayName: displayName || username,
        password,
        role: 'user', // NEVER appointed yet — waits for Admin email verification!
      });
      newToken = signSessionToken(db, account);
    } else if (account.role === 'admin') {
      return res.status(400).json({ error: 'You are already the sole Admin.' });
    } else if (account.role === 'officer') {
      return res.status(400).json({ error: 'You are already an Officer.' });
    }
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  cred.status = 'awaiting_verification';
  cred.claimedByAccountId = account.id;
  cred.claimedByUsername = account.username;

  const request = createOfficerRequest(db, {
    account,
    requestedBy: account.username,
    reason: reason || (cred.intendedFor ? `Redeemed credential issued for ${cred.intendedFor}` : 'Redeemed Admin-issued Officer credential'),
    credentialId: cred.id,
    credentialHint: cred.codeHint,
  });

  const toEmail = getApprovalEmail(db);
  const siteUrl = getSiteUrl(req);
  request.emailStatus = await sendOfficerApprovalEmail({
    toEmail,
    request,
    siteUrl,
    webhookUrl: db.settings.webhookEnabled ? db.settings.webhookUrl : '',
  });

  await recordAlert(db, {
    type: 'warning',
    title: `Officer credential submitted: ${account.displayName}`,
    message: `${account.displayName} (@${account.username}) submitted credential ${cred.codeHint}. Awaiting Admin email verification.`,
    source: 'credential',
  });

  saveDb(db);
  res.status(201).json({
    ok: true,
    token: newToken,
    user: sanitizeAccount(account),
    emailStatus: request.emailStatus,
    state: enrichState(db, account),
  });
});

// Request Officer role (now requires a valid Admin-issued Officer credential!)
app.post('/api/auth/request-officer', requireRole('user'), async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const account = auth.accounts.find((a) => a.id === req.user.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  if (account.role === 'admin') return res.status(400).json({ error: 'You are already the Admin' });
  if (account.role === 'officer') return res.status(400).json({ error: 'You already have the Officer role' });

  const cred = findMatchingIssuedCredential(db, req.body?.credentialCode);
  if (!cred) {
    return res.status(403).json({
      error: 'A valid Officer credential issued by the Admin (@kavin) is required before verification email is sent.',
    });
  }

  cred.status = 'awaiting_verification';
  cred.claimedByAccountId = account.id;
  cred.claimedByUsername = account.username;

  const reason = String(req.body?.reason || '').trim();
  const request = createOfficerRequest(db, {
    account,
    requestedBy: account.username,
    reason,
    credentialId: cred.id,
    credentialHint: cred.codeHint,
  });
  const toEmail = getApprovalEmail(db);
  const siteUrl = getSiteUrl(req);
  request.emailStatus = await sendOfficerApprovalEmail({
    toEmail,
    request,
    siteUrl,
    webhookUrl: db.settings.webhookEnabled ? db.settings.webhookUrl : '',
  });
  await recordAlert(db, {
    type: 'warning',
    title: `Officer credential submitted: ${account.displayName}`,
    message: `${account.displayName} (@${account.username}) submitted credential ${cred.codeHint}. Verification sent to ${toEmail}.`,
    source: 'credential',
  });
  saveDb(db);
  res.status(201).json({
    ok: true,
    emailStatus: request.emailStatus,
    state: enrichState(db, req.user),
  });
});

// Admin views pending & recent Officer requests (with Approve/Deny links)
app.get('/api/auth/officer-requests', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const siteUrl = getSiteUrl(req);
  res.json({
    approvalEmail: getApprovalEmail(db),
    requests: auth.officerRequests.map((r) => sanitizeOfficerRequestForAdmin(r, siteUrl)),
  });
});

// One-click email approval links (token-verified, 48h expiry)
app.get('/api/auth/officer-requests/:token/:action(approve|deny)', async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const { token, action } = req.params;
  const siteUrl = getSiteUrl(req);
  const request = auth.officerRequests.find((r) => r.token === token);
  const result = resolveOfficerRequestRecord(db, request, action, 'email');
  if (!result.ok) {
    return res.status(result.status).send(
      renderApprovalHtmlPage({
        ok: false,
        title: 'Approval Link Invalid',
        message: result.error,
        siteUrl,
      })
    );
  }
  await recordAlert(db, {
    type: action === 'approve' ? 'safe' : 'warning',
    title: action === 'approve'
      ? `${result.account.displayName} approved as Officer!`
      : `Officer request denied for ${result.account.displayName}`,
    message: `Resolved via Admin email approval link.`,
    source: 'email-approval',
  });
  saveDb(db);
  res.send(
    renderApprovalHtmlPage({
      ok: action === 'approve',
      title: action === 'approve' ? 'Officer Role Approved!' : 'Officer Request Denied',
      message:
        action === 'approve'
          ? `${result.account.displayName} (@${result.account.username}) is now an Officer on CodeSquad.`
          : `${result.account.displayName} (@${result.account.username}) remains a regular User.`,
      siteUrl,
    })
  );
});

// Admin resolves Officer request from inside the dashboard
app.post('/api/auth/officer-requests/:id/resolve', requireRole('admin'), async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const request = auth.officerRequests.find((r) => r.id === req.params.id);
  const decision = req.body?.decision === 'approve' ? 'approve' : 'deny';
  const result = resolveOfficerRequestRecord(db, request, decision, 'dashboard');
  if (!result.ok) return res.status(result.status).json({ error: result.error });

  await recordAlert(db, {
    type: decision === 'approve' ? 'safe' : 'warning',
    title:
      decision === 'approve'
        ? `${result.account.displayName} approved as Officer!`
        : `Officer request denied for ${result.account.displayName}`,
    message: `Resolved by Admin (@${req.user.username}) from the Roles tab.`,
    source: 'approval',
  });
  saveDb(db);
  const siteUrl = getSiteUrl(req);
  res.json({
    result,
    accounts: auth.accounts.map(sanitizeAccount),
    requests: auth.officerRequests.map((r) => sanitizeOfficerRequestForAdmin(r, siteUrl)),
    state: enrichState(db, req.user),
  });
});

app.get('/api/auth/accounts', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  res.json({ accounts: ensureAuthState(db).accounts.map(sanitizeAccount) });
});

// Create account (if Officer requested, creates as User + sends email approval request!)
app.post('/api/auth/accounts', requireRole('admin'), async (req, res) => {
  const db = loadDb();
  const { username, displayName, password, role = 'user', memberId = null, reason = '' } = req.body || {};
  const requestedRole = normalizeRole(role);
  try {
    const initialRole = requestedRole === 'officer' ? 'user' : requestedRole;
    const account = createAccountRecord(db, { username, displayName, password, role: initialRole, memberId });
    let pendingRequest = null;
    if (requestedRole === 'officer') {
      const request = createOfficerRequest(db, {
        account,
        requestedBy: req.user.username,
        reason: reason || 'New Officer account created — awaiting Admin email approval.',
      });
      const toEmail = getApprovalEmail(db);
      const siteUrl = getSiteUrl(req);
      request.emailStatus = await sendOfficerApprovalEmail({
        toEmail,
        request,
        siteUrl,
        webhookUrl: db.settings.webhookEnabled ? db.settings.webhookUrl : '',
      });
      pendingRequest = sanitizeOfficerRequestForAdmin(request, siteUrl);
    }
    saveDb(db);
    res.status(201).json({
      account: sanitizeAccount(account),
      pendingRequest,
      accounts: ensureAuthState(db).accounts.map(sanitizeAccount),
      state: enrichState(db, account),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update account (promoting to Officer triggers email approval; Admin locked to sole owner)
app.patch('/api/auth/accounts/:id', requireRole('admin'), async (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const account = auth.accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });

  let pendingRequest = null;
  const { displayName, role, memberId, password } = req.body || {};
  if (role !== undefined) {
    const nextRole = normalizeRole(role);
    if (nextRole === 'admin' && account.role !== 'admin') {
      return res.status(403).json({ error: 'Only the sole owner (@kavin) can hold the Admin role' });
    }
    if (account.role === 'admin' && nextRole !== 'admin') {
      return res.status(400).json({ error: 'The sole Admin account cannot be demoted' });
    }
    if (nextRole === 'officer' && account.role !== 'officer') {
      if (req.body?.directApprove === true) {
        account.role = 'officer';
        await recordAlert(db, {
          type: 'safe',
          title: `${account.displayName} appointed as Officer`,
          message: `Directly appointed by sole Admin (@${req.user.username}).`,
          source: 'admin',
        });
      } else {
        const request = createOfficerRequest(db, {
          account,
          requestedBy: req.user.username,
          reason: 'Promotion to Officer — awaiting Admin email approval.',
        });
        const toEmail = getApprovalEmail(db);
        const siteUrl = getSiteUrl(req);
        request.emailStatus = await sendOfficerApprovalEmail({
          toEmail,
          request,
          siteUrl,
          webhookUrl: db.settings.webhookEnabled ? db.settings.webhookUrl : '',
        });
        pendingRequest = sanitizeOfficerRequestForAdmin(request, siteUrl);
      }
    } else {
      account.role = nextRole;
    }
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
    pendingRequest,
    accounts: auth.accounts.map(sanitizeAccount),
    state: enrichState(db, account),
  });
});

app.delete('/api/auth/accounts/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const auth = ensureAuthState(db);
  const target = auth.accounts.find((a) => a.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });
  if (target.id === req.user.id || target.role === 'admin') {
    return res.status(400).json({ error: 'Cannot delete the sole Admin account' });
  }
  auth.accounts = auth.accounts.filter((a) => a.id !== req.params.id);
  saveDb(db);
  res.json({ accounts: auth.accounts.map(sanitizeAccount), state: enrichState(db, req.user) });
});

// ───────── SQUAD MEMBERS ─────────

app.post('/api/members', requireRole('officer'), async (req, res) => {
  const { name, role, leetcodeUsername, gfgUsername, color, dailyGoalOverride, alertsEnabled, customNote } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' });
  if (!String(leetcodeUsername || '').trim() && !String(gfgUsername || '').trim()) {
    return res.status(400).json({ error: 'Provide at least a LeetCode or GeeksforGeeks username' });
  }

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

  res.status(201).json({ memberId: member.id, syncResult, state: enrichState(db, req.user) });
});

app.patch('/api/members/:id', requireRole('user'), async (req, res) => {
  const db = loadDb();
  const member = db.members.find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const isOfficerOrAdmin = hasRole(req.user.role, 'officer');
  const isOwnMember = Boolean(req.user.memberId && req.user.memberId === member.id);
  if (!isOfficerOrAdmin && !isOwnMember) {
    return res.status(403).json({ error: 'You can only edit your own LeetCode / GFG IDs' });
  }

  const prevLc = member.leetcodeUsername || '';
  const prevGfg = member.gfgUsername || '';

  const allowedFields = isOfficerOrAdmin
    ? ['name', 'leetcodeUsername', 'gfgUsername', 'color', 'alertsEnabled', 'customNote']
    : ['name', 'leetcodeUsername', 'gfgUsername', 'customNote'];
  for (const key of allowedFields) {
    if (req.body[key] !== undefined) {
      member[key] = typeof req.body[key] === 'string' ? req.body[key].trim() : req.body[key];
    }
  }
  if (req.body.role !== undefined && isOfficerOrAdmin) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin can change member roles' });
    }
    member.role = normalizeRole(req.body.role);
  }
  if (req.body.dailyGoalOverride !== undefined && isOfficerOrAdmin) {
    const val = req.body.dailyGoalOverride;
    member.dailyGoalOverride = val === '' || val === null || Number(val) <= 0 ? null : Number(val);
  }

  const handlesChanged =
    (member.leetcodeUsername || '') !== prevLc || (member.gfgUsername || '') !== prevGfg;

  let syncResult = null;
  if (handlesChanged && (member.leetcodeUsername || member.gfgUsername)) {
    try {
      syncResult = await syncMemberLive(member, db.settings.timezone);
    } catch (err) {
      console.error('[api] Post-edit sync failed:', err.message);
    }
  }

  saveDb(db);
  res.json({ syncResult, state: enrichState(db, req.user) });
});

app.delete('/api/members/:id', requireRole('admin'), (req, res) => {
  const db = loadDb();
  const before = db.members.length;
  db.members = db.members.filter((m) => m.id !== req.params.id);
  if (db.members.length === before) return res.status(404).json({ error: 'Member not found' });
  db.manualLogs = db.manualLogs.filter((l) => l.memberId !== req.params.id);
  for (const g of db.groups || []) {
    g.memberIds = (g.memberIds || []).filter((id) => id !== req.params.id);
  }
  for (const b of db.batches || []) {
    b.memberIds = (b.memberIds || []).filter((id) => id !== req.params.id);
  }
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

// ───────── BATCHES (Officer & Admin only) ─────────

app.post('/api/batches', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.batches)) db.batches = [];
  const { name, description = '', color = '#6366f1', dailyGoal = null, memberIds = [] } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Batch name is required' });
  }
  const batch = {
    id: crypto.randomUUID(),
    name: String(name).trim().slice(0, 64),
    description: String(description || '').trim().slice(0, 200),
    color: String(color || '#6366f1'),
    dailyGoal: dailyGoal ? Math.min(20, Math.max(1, Number(dailyGoal) || 1)) : null,
    memberIds: Array.isArray(memberIds) ? [...new Set(memberIds)] : [],
    createdByAccountId: req.user.id,
    createdByUsername: req.user.username,
    createdAt: new Date().toISOString(),
  };
  db.batches.unshift(batch);
  saveDb(db);
  res.status(201).json({ batch, state: enrichState(db, req.user) });
});

app.patch('/api/batches/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.batches)) db.batches = [];
  const batch = db.batches.find((b) => b.id === req.params.id);
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  if (
    req.user.role !== 'admin' &&
    batch.createdByAccountId &&
    batch.createdByAccountId !== req.user.id
  ) {
    return res.status(403).json({ error: 'Only the Officer who created this Batch or Admin can edit it' });
  }

  const { name, description, color, dailyGoal, memberIds } = req.body || {};
  if (typeof name === 'string' && name.trim()) batch.name = name.trim().slice(0, 64);
  if (description !== undefined) batch.description = String(description || '').trim().slice(0, 200);
  if (typeof color === 'string' && color.trim()) batch.color = color.trim();
  if (dailyGoal !== undefined) {
    batch.dailyGoal = dailyGoal === '' || dailyGoal === null ? null : Math.min(20, Math.max(1, Number(dailyGoal) || 1));
  }
  if (Array.isArray(memberIds)) batch.memberIds = [...new Set(memberIds)];

  saveDb(db);
  res.json({ batch, state: enrichState(db, req.user) });
});

app.delete('/api/batches/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.batches)) db.batches = [];
  const batch = db.batches.find((b) => b.id === req.params.id);
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  if (
    req.user.role !== 'admin' &&
    batch.createdByAccountId &&
    batch.createdByAccountId !== req.user.id
  ) {
    return res.status(403).json({ error: 'Only the Officer who created this Batch or Admin can delete it' });
  }
  db.batches = db.batches.filter((b) => b.id !== req.params.id);
  for (const g of db.groups || []) {
    if (g.batchId === req.params.id) g.batchId = null;
  }
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

app.post('/api/batches/:id/members', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.batches)) db.batches = [];
  const batch = db.batches.find((b) => b.id === req.params.id);
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  if (
    req.user.role !== 'admin' &&
    batch.createdByAccountId &&
    batch.createdByAccountId !== req.user.id
  ) {
    return res.status(403).json({ error: 'Only the Officer who created this Batch or Admin can edit it' });
  }

  const { action, memberId } = req.body || {};
  if (!memberId || !(db.members || []).some((m) => m.id === memberId)) {
    return res.status(404).json({ error: 'Member not found' });
  }
  if (!Array.isArray(batch.memberIds)) batch.memberIds = [];

  if (action === 'remove') {
    batch.memberIds = batch.memberIds.filter((id) => id !== memberId);
    for (const g of db.groups || []) {
      if (g.batchId === batch.id && Array.isArray(g.memberIds)) {
        g.memberIds = g.memberIds.filter((id) => id !== memberId);
      }
    }
  } else if (action === 'add') {
    if (!batch.memberIds.includes(memberId)) batch.memberIds.push(memberId);
  } else {
    return res.status(400).json({ error: 'Action must be "add" or "remove"' });
  }

  saveDb(db);
  res.json({ batch, state: enrichState(db, req.user) });
});

// ───────── GROUPS (Any User, Officer, or Admin) ─────────

app.post('/api/groups', requireRole('user'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.groups)) db.groups = [];
  const { name, description = '', color = '#10b981', batchId = null, memberIds = [] } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Group name is required' });
  }
  const safeBatchId =
    batchId && (db.batches || []).some((b) => b.id === batchId) ? batchId : null;
  const initialMembers = Array.isArray(memberIds) ? [...new Set(memberIds)] : [];
  if (req.user.memberId && !initialMembers.includes(req.user.memberId)) {
    initialMembers.push(req.user.memberId);
  }
  const group = {
    id: crypto.randomUUID(),
    name: String(name).trim().slice(0, 64),
    description: String(description || '').trim().slice(0, 200),
    color: String(color || '#10b981'),
    batchId: safeBatchId,
    memberIds: initialMembers,
    createdByAccountId: req.user.id,
    createdByUsername: req.user.username,
    createdAt: new Date().toISOString(),
  };
  db.groups.unshift(group);
  saveDb(db);
  res.status(201).json({ group, state: enrichState(db, req.user) });
});

app.patch('/api/groups/:id', requireRole('user'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.groups)) db.groups = [];
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (!hasRole(req.user.role, 'officer') && group.createdByAccountId !== req.user.id) {
    return res.status(403).json({ error: 'Users can only edit their own groups' });
  }

  const { name, description, color, batchId, memberIds } = req.body || {};
  if (typeof name === 'string' && name.trim()) group.name = name.trim().slice(0, 64);
  if (description !== undefined) group.description = String(description || '').trim().slice(0, 200);
  if (typeof color === 'string' && color.trim()) group.color = color.trim();
  if (batchId !== undefined) {
    group.batchId = batchId && (db.batches || []).some((b) => b.id === batchId) ? batchId : null;
  }
  if (Array.isArray(memberIds)) group.memberIds = [...new Set(memberIds)];

  saveDb(db);
  res.json({ group, state: enrichState(db, req.user) });
});

app.delete('/api/groups/:id', requireRole('user'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.groups)) db.groups = [];
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (!hasRole(req.user.role, 'officer') && group.createdByAccountId !== req.user.id) {
    return res.status(403).json({ error: 'Users can only delete their own groups' });
  }
  db.groups = db.groups.filter((g) => g.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

// ───────── SHAREABLE INVITE LINKS (Created by Officer/Admin; anyone can join as User) ─────────

function buildInviteUrl(req, code) {
  return `${getSiteUrl(req)}/?invite=${encodeURIComponent(code)}`;
}

function validateInvite(invite) {
  if (!invite) return { ok: false, status: 404, error: 'Invite link not found' };
  if (invite.status !== 'active') return { ok: false, status: 410, error: 'This invite link has been revoked' };
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
    return { ok: false, status: 410, error: 'This invite link has expired' };
  }
  if (invite.maxUses && invite.usesCount >= invite.maxUses) {
    return { ok: false, status: 410, error: 'This invite link has reached its maximum uses' };
  }
  return { ok: true };
}

app.get('/api/invites', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.invites)) db.invites = [];
  const list = db.invites
    .filter((inv) => req.user.role === 'admin' || inv.createdByAccountId === req.user.id)
    .map((inv) => ({
      ...inv,
      url: buildInviteUrl(req, inv.code),
      batchName: (db.batches || []).find((b) => b.id === inv.batchId)?.name || null,
      groupName: (db.groups || []).find((g) => g.id === inv.groupId)?.name || null,
    }));
  res.json({ invites: list });
});

app.post('/api/invites', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.invites)) db.invites = [];
  const { label = '', batchId = null, groupId = null, maxUses = null, ttlDays = 7 } = req.body || {};

  const safeBatchId = batchId && (db.batches || []).some((b) => b.id === batchId) ? batchId : null;
  const safeGroupId = groupId && (db.groups || []).some((g) => g.id === groupId) ? groupId : null;
  const code = crypto.randomBytes(5).toString('hex').toUpperCase();

  const invite = {
    id: crypto.randomUUID(),
    code,
    label: String(label || '').trim().slice(0, 64) || 'Squad Invite Link',
    batchId: safeBatchId,
    groupId: safeGroupId,
    maxUses: maxUses && Number(maxUses) > 0 ? Math.min(500, Number(maxUses)) : null,
    usesCount: 0,
    expiresAt: new Date(Date.now() + Math.max(1, Math.min(90, Number(ttlDays) || 7)) * 24 * 60 * 60 * 1000).toISOString(),
    status: 'active',
    createdByAccountId: req.user.id,
    createdByUsername: req.user.username,
    createdAt: new Date().toISOString(),
  };

  db.invites.unshift(invite);
  if (db.invites.length > 50) db.invites = db.invites.slice(0, 50);
  saveDb(db);

  res.status(201).json({
    invite: {
      ...invite,
      url: buildInviteUrl(req, invite.code),
      batchName: (db.batches || []).find((b) => b.id === invite.batchId)?.name || null,
      groupName: (db.groups || []).find((g) => g.id === invite.groupId)?.name || null,
    },
  });
});

app.delete('/api/invites/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.invites)) db.invites = [];
  const inv = db.invites.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ error: 'Invite link not found' });
  if (req.user.role !== 'admin' && inv.createdByAccountId !== req.user.id) {
    return res.status(403).json({ error: 'You can only revoke invite links you created' });
  }
  if (inv.status === 'active') {
    inv.status = 'revoked';
  } else {
    db.invites = db.invites.filter((i) => i.id !== req.params.id);
  }
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/invites/:code/preview', (req, res) => {
  const db = loadDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const inv = (db.invites || []).find((i) => i.code === code);
  const check = validateInvite(inv);
  if (!check.ok) return res.status(check.status).json({ valid: false, error: check.error });

  res.json({
    valid: true,
    code: inv.code,
    label: inv.label,
    invitedBy: inv.createdByUsername,
    batchName: (db.batches || []).find((b) => b.id === inv.batchId)?.name || null,
    groupName: (db.groups || []).find((g) => g.id === inv.groupId)?.name || null,
    squadName: db.settings.squadName || 'CodeSquad',
    expiresAt: inv.expiresAt,
  });
});

app.post('/api/invites/:code/accept', async (req, res) => {
  const db = loadDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const inv = (db.invites || []).find((i) => i.code === code);
  const check = validateInvite(inv);
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  const { username, displayName, password, leetcodeUsername = '', gfgUsername = '' } = req.body || {};
  const cleanName = String(displayName || username || '').trim();
  const lc = cleanLeetCodeHandle(leetcodeUsername);
  const gfg = cleanGfgHandle(gfgUsername);

  if (!lc) {
    return res.status(400).json({ error: 'Please enter your LeetCode username (or profile URL) to link your account.' });
  }

  try {
    const member = createEmptyMember({
      name: cleanName,
      role: 'user',
      leetcodeUsername: lc,
      gfgUsername: gfg,
      color: ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'][db.members.length % 6],
    });
    const syncResult = await syncMemberLive(member, db.settings.timezone);
    if (!syncResult.leetcode?.ok) {
      return res.status(400).json({
        error: syncResult.leetcode?.message || `Could not verify LeetCode user "${lc}". Check your username and try again.`,
      });
    }

    const account = createAccountRecord(db, {
      username,
      displayName: cleanName,
      password,
      role: 'user', // HARDCODED: invites only join as User
      memberId: member.id,
    });

    db.members.push(member);
    if (inv.batchId) {
      const batch = (db.batches || []).find((b) => b.id === inv.batchId);
      if (batch) {
        if (!Array.isArray(batch.memberIds)) batch.memberIds = [];
        if (!batch.memberIds.includes(member.id)) batch.memberIds.push(member.id);
      }
    }
    if (inv.groupId) {
      const group = (db.groups || []).find((g) => g.id === inv.groupId);
      if (group) {
        if (!Array.isArray(group.memberIds)) group.memberIds = [];
        if (!group.memberIds.includes(member.id)) group.memberIds.push(member.id);
      }
    }
    inv.usesCount = (inv.usesCount || 0) + 1;

    await recordAlert(db, {
      type: 'safe',
      title: `${cleanName} joined via invite link!`,
      message: `${cleanName} (@${account.username}) accepted @${inv.createdByUsername}'s invite${inv.label ? ` (${inv.label})` : ''}.`,
      memberIds: [member.id],
      memberNames: [cleanName],
      source: 'invite',
    });

    saveDb(db);
    const token = signSessionToken(db, account);
    res.status(201).json({
      token,
      user: sanitizeAccount(account),
      state: enrichState(db, account),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ───────── TODAY'S ASSIGNED 2-PROBLEM TASK (Officer/Admin assign; Users complete) ─────────

app.post('/api/daily-tasks', requireRole('officer'), async (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.dailyTasks)) db.dailyTasks = [];
  const {
    title = "Today's Challenge",
    problems = [],
    batchId = null,
    dueTime = null,
    durationDays = 1,
  } = req.body || {};
  const safeBatchId =
    batchId && (db.batches || []).some((b) => b.id === batchId) ? batchId : null;
  const targetBatch = safeBatchId ? (db.batches || []).find((b) => b.id === safeBatchId) : null;
  const safeDueTime =
    typeof dueTime === 'string' && /^\d{2}:\d{2}$/.test(dueTime.trim()) ? dueTime.trim() : null;
  const safeDurationDays = Math.min(365, Math.max(1, Math.round(Number(durationDays) || 1)));
  const durationLabelMap = { 1: '1 Day', 3: '3 Days', 7: '1 Week', 30: '1 Month', 365: '1 Year' };
  const durationLabel = durationLabelMap[safeDurationDays] || `${safeDurationDays} Days`;

  const cleanedProblems = (Array.isArray(problems) ? problems : [])
    .filter((p) => p && String(p.url || '').trim())
    .slice(0, 30)
    .map((p, idx) => {
      const url = String(p.url).trim();
      const parsed = parseProblemLink(url);
      if (!/^https?:\/\//i.test(url)) {
        throw new Error(`Problem ${idx + 1} link must start with http:// or https://`);
      }
      return {
        id: p.id || `p${idx + 1}`,
        title: String(p.title || '').trim() || parsed.inferredTitle || `Problem ${idx + 1}`,
        url,
        slug: parsed.slug,
        platform: ['leetcode', 'gfg', 'other'].includes(p.platform) ? p.platform : parsed.platform,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(p.difficulty) ? p.difficulty : 'Medium',
      };
    });

  if (cleanedProblems.length === 0) {
    return res.status(400).json({ error: 'Add at least 1 problem link' });
  }

  const todayKey = getDateKey(new Date(), db.settings.timezone);
  const addDaysKey = (dk, delta) => {
    const [y, m, d] = dk.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
  };
  const endDateKey = addDaysKey(todayKey, safeDurationDays - 1);

  let existing = db.dailyTasks.find((t) => {
    if ((t.batchId || null) !== safeBatchId) return false;
    if (t.endDateKey) {
      const start = t.startDateKey || t.dateKey;
      return Boolean(start && todayKey >= start && todayKey <= t.endDateKey);
    }
    return t.dateKey === todayKey;
  });

  if (existing) {
    existing.batchId = safeBatchId;
    existing.dueTime = safeDueTime;
    existing.durationDays = safeDurationDays;
    existing.durationLabel = durationLabel;
    existing.startDateKey = todayKey;
    existing.endDateKey = endDateKey;
    existing.title = String(title || '').trim().slice(0, 64) || "Today's Challenge";
    existing.problems = cleanedProblems;
    if (!existing.completions || typeof existing.completions !== 'object') existing.completions = {};
    existing.updatedAt = new Date().toISOString();
    existing.assignedByUsername = req.user.username;
  } else {
    existing = {
      id: crypto.randomUUID(),
      dateKey: todayKey,
      startDateKey: todayKey,
      endDateKey,
      durationDays: safeDurationDays,
      durationLabel,
      batchId: safeBatchId,
      dueTime: safeDueTime,
      title: String(title || '').trim().slice(0, 64) || "Today's Challenge",
      problems: cleanedProblems,
      completions: {},
      assignedByAccountId: req.user.id,
      assignedByUsername: req.user.username,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.dailyTasks.unshift(existing);
    if (db.dailyTasks.length > 60) db.dailyTasks = db.dailyTasks.slice(0, 60);
  }

  await recordAlert(db, {
    type: 'warning',
    title: targetBatch
      ? `[${targetBatch.name}] Today's task assigned by @${req.user.username}!`
      : `Today's task assigned by @${req.user.username}!`,
    message: cleanedProblems.map((p, i) => `${i + 1}. ${p.title}`).join(' · '),
    source: 'task',
  });

  saveDb(db);
  res.status(201).json({ task: existing, state: enrichState(db, req.user) });
});

app.delete('/api/daily-tasks/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.dailyTasks)) db.dailyTasks = [];
  db.dailyTasks = db.dailyTasks.filter((t) => t.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

// ───────── TIMED BATCH MOCK CONTESTS (Officer/Admin create; Batch members compete) ─────────

app.post('/api/contests', requireRole('officer'), async (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.contests)) db.contests = [];
  const { title = 'Batch Mock Contest', batchId = null, durationMinutes = 60, problems = [] } = req.body || {};
  const safeBatchId =
    batchId && (db.batches || []).some((b) => b.id === batchId) ? batchId : null;
  if (safeBatchId && req.user.role !== 'admin') {
    const batch = db.batches.find((b) => b.id === safeBatchId);
    if (batch?.createdByAccountId && batch.createdByAccountId !== req.user.id) {
      return res.status(403).json({ error: 'Only the Officer who created this Batch or Admin can launch a contest for it' });
    }
  }
  const safeDuration = Math.min(360, Math.max(10, Math.round(Number(durationMinutes) || 60)));

  let cleanedProblems = [];
  try {
    cleanedProblems = (Array.isArray(problems) ? problems : [])
      .filter((p) => p && String(p.url || '').trim())
      .slice(0, 10)
      .map((p, idx) => {
        const url = String(p.url).trim();
        if (!/^https?:\/\//i.test(url)) {
          throw new Error(`Problem ${idx + 1} link must start with http:// or https://`);
        }
        const parsed = parseProblemLink(url);
        return {
          id: p.id || `c${idx + 1}`,
          title: String(p.title || '').trim() || parsed.inferredTitle || `Problem ${idx + 1}`,
          url,
          slug: parsed.slug,
          platform: ['leetcode', 'gfg', 'other'].includes(p.platform) ? p.platform : parsed.platform,
          difficulty: ['Easy', 'Medium', 'Hard'].includes(p.difficulty) ? p.difficulty : 'Medium',
        };
      });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  if (cleanedProblems.length === 0) {
    return res.status(400).json({ error: 'Add at least 1 problem to launch a mock contest' });
  }

  const now = Date.now();
  const contest = {
    id: crypto.randomUUID(),
    title: String(title || '').trim().slice(0, 64) || 'Batch Mock Contest',
    batchId: safeBatchId,
    durationMinutes: safeDuration,
    startsAt: new Date(now).toISOString(),
    endsAt: new Date(now + safeDuration * 60 * 1000).toISOString(),
    problems: cleanedProblems,
    createdByAccountId: req.user.id,
    createdByUsername: req.user.username,
    createdAt: new Date(now).toISOString(),
  };

  db.contests.unshift(contest);
  if (db.contests.length > 30) db.contests = db.contests.slice(0, 30);

  const batchObj = safeBatchId ? (db.batches || []).find((b) => b.id === safeBatchId) : null;
  await recordAlert(db, {
    type: 'warning',
    title: batchObj
      ? `[${batchObj.name}] Timed Mock Contest Started (${safeDuration}m)!`
      : `Timed Mock Contest Started (${safeDuration}m)!`,
    message: `${contest.title}: ${cleanedProblems.map((p) => p.title).join(', ')}`,
    source: 'task',
  });

  saveDb(db);
  res.status(201).json({ contest, state: enrichState(db, req.user) });
});

app.delete('/api/contests/:id', requireRole('officer'), (req, res) => {
  const db = loadDb();
  if (!Array.isArray(db.contests)) db.contests = [];
  const existing = db.contests.find((c) => c.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Contest not found' });
  if (req.user.role !== 'admin' && existing.createdByAccountId && existing.createdByAccountId !== req.user.id) {
    return res.status(403).json({ error: 'Only the Officer who created this contest or Admin can delete it' });
  }
  db.contests = db.contests.filter((c) => c.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

app.post('/api/daily-tasks/:id/toggle', requireRole('user'), async (req, res) => {
  const db = loadDb();
  const task = (db.dailyTasks || []).find((t) => t.id === req.params.id);
  if (!task) return res.status(404).json({ error: 'Daily task not found' });

  const { problemId, memberId } = req.body || {};
  const targetMemberId = memberId || req.user.memberId;
  if (!targetMemberId) {
    return res.status(400).json({ error: 'Link your account to a member card to track task progress' });
  }
  if (!canEditMemberLog(req.user, targetMemberId)) {
    return res.status(403).json({ error: 'Users can only mark their own assigned tasks complete' });
  }
  if (!task.problems.some((p) => p.id === problemId)) {
    return res.status(404).json({ error: 'Problem not found in this task' });
  }

  if (!task.completions || typeof task.completions !== 'object') task.completions = {};
  if (!Array.isArray(task.completions[problemId])) task.completions[problemId] = [];

  const list = task.completions[problemId];
  const idx = list.indexOf(targetMemberId);
  let completed = false;
  if (idx >= 0) {
    list.splice(idx, 1);
    completed = false;
  } else {
    list.push(targetMemberId);
    completed = true;
  }

  saveDb(db);
  const enriched = enrichState(db);
  const member = enriched.members.find((m) => m.id === targetMemberId);
  if (completed && member && member.computed.tasksCompletedCount >= member.computed.tasksTotalCount) {
    await recordAlert(db, {
      type: 'safe',
      title: `${member.name} completed all assigned tasks!`,
      message: `${member.name} finished ${member.computed.tasksCompletedCount}/${member.computed.tasksTotalCount} of today's assigned problems.`,
      memberIds: [member.id],
      memberNames: [member.name],
      source: 'task',
      dedupeKey: `${task.dateKey}:task-done:${member.id}`,
    });
    saveDb(db);
  }

  res.json({ completed, state: enrichState(db, req.user) });
});

app.post('/api/members/:id/sync', async (req, res) => {
  const db = loadDb();
  const member = db.members.find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const result = await syncMemberLive(member, db.settings.timezone);
  saveDb(db);
  await evaluateScheduledAlerts(db);
  res.json({ result, state: enrichState(db, req.user) });
});

app.post('/api/sync', async (req, res) => {
  const db = loadDb();
  const isAuto = Boolean(req.body?.auto);
  const now = Date.now();
  const minIntervalMs = isAuto ? 90 * 1000 : 0;

  const targets = db.members.filter((m) => {
    if (m.isDemo && !m.leetcodeUsername && !m.gfgUsername) return false;
    if (minIntervalMs > 0 && m.lastSyncedAt) {
      const elapsed = now - new Date(m.lastSyncedAt).getTime();
      if (elapsed < minIntervalMs) return false;
    }
    return true;
  });

  if (targets.length === 0) {
    return res.json({ results: [], skipped: true, state: enrichState(db, req.user) });
  }

  const results = await Promise.all(
    targets.map(async (member) => {
      try {
        return await syncMemberLive(member, db.settings.timezone);
      } catch (err) {
        return { id: member.id, name: member.name, error: err.message };
      }
    })
  );

  db.settings.lastAutoSyncAt = new Date().toISOString();
  saveDb(db);

  // Auto-celebrate members who completed today's assigned 2-problem task via LeetCode sync
  const enriched = enrichState(db);
  if (enriched.todayTask && enriched.todayTask.problems.length > 0) {
    for (const m of enriched.members) {
      if (m.computed.tasksTotalCount > 0 && m.computed.tasksCompletedCount >= m.computed.tasksTotalCount) {
        await recordAlert(db, {
          type: 'safe',
          title: `${m.name} completed all assigned tasks!`,
          message: `Auto-detected ${m.computed.tasksCompletedCount}/${m.computed.tasksTotalCount} solved via LeetCode sync.`,
          memberIds: [m.id],
          memberNames: [m.name],
          source: 'leetcode-auto',
          dedupeKey: `${enriched.todayTask.dateKey}:task-done:${m.id}`,
        });
      }
    }
  }

  await evaluateScheduledAlerts(db);
  res.json({ results, state: enrichState(db, req.user) });
});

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

  res.status(201).json({ log, state: enrichState(db, req.user) });
});

app.delete('/api/logs/:id', requireRole('user'), (req, res) => {
  const db = loadDb();
  const log = db.manualLogs.find((l) => l.id === req.params.id);
  if (!log) return res.status(404).json({ error: 'Log not found' });
  if (!hasRole(req.user.role, 'officer') && log.createdByAccountId !== req.user.id && log.memberId !== req.user.memberId) {
    return res.status(403).json({ error: 'Only Officers/Admins or the log owner can delete this log' });
  }
  db.manualLogs = db.manualLogs.filter((l) => l.id !== req.params.id);
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

app.patch('/api/settings', requireRole('officer'), async (req, res) => {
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
  if (req.user?.role === 'admin' && typeof body.adminApprovalEmail === 'string' && body.adminApprovalEmail.includes('@')) {
    s.adminApprovalEmail = body.adminApprovalEmail.trim();
  }

  saveDb(db);
  await evaluateScheduledAlerts(db);
  res.json({ state: enrichState(db, req.user) });
});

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

  res.status(201).json({ alert: entry, state: enrichState(db, req.user) });
});

app.post('/api/alerts/clear', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  db.alerts = [];
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

app.post('/api/demo/clear', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  db.members = db.members.filter((m) => !m.isDemo);
  db.alerts = db.alerts.filter((a) => a.source !== 'demo');
  db.deliveredDedupeKeys = [];
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

app.post('/api/demo/restore', requireRole('admin'), (_req, res) => {
  const db = loadDb();
  const { members, alerts } = createDemoData(db.settings.timezone);
  const existingIds = new Set(db.members.map((m) => m.id));
  for (const m of members) {
    if (!existingIds.has(m.id)) db.members.push(m);
  }
  db.alerts = [...alerts, ...db.alerts].slice(0, 100);
  saveDb(db);
  res.json({ state: enrichState(db, req.user) });
});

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

setInterval(async () => {
  try {
    const db = loadDb();
    await evaluateScheduledAlerts(db);
  } catch (err) {
    console.error('[alerts] Scheduled check error:', err.message);
  }
}, 60 * 1000);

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
