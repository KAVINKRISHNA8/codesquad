import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { createDemoData, createEmptyMember, getDateKey } from '../../server/store.js';
import { syncMemberLive, cleanLeetCodeHandle, cleanGfgHandle } from '../../server/fetchers.js';
import { enrichState, evaluateScheduledAlerts, recordAlert, parseProblemLink } from '../../server/alerts.js';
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
} from '../../server/auth.js';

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

function openStore(context) {
  const deployCtx = context?.deploy?.context;
  const storeName = deployCtx === 'production' ? 'codesquad-prod' : 'codesquad-preview';
  return getStore({ name: storeName, consistency: 'strong' });
}

async function readDb(store) {
  let db = null;
  try {
    const existing = await store.get(STATE_KEY, { type: 'json' });
    if (existing && typeof existing === 'object') {
      const fallback = buildInitialState();
      db = {
        ...fallback,
        ...existing,
        settings: { ...fallback.settings, ...(existing.settings || {}) },
        members: Array.isArray(existing.members) ? existing.members : fallback.members,
        batches: Array.isArray(existing.batches) ? existing.batches : [],
        groups: Array.isArray(existing.groups) ? existing.groups : [],
        invites: Array.isArray(existing.invites) ? existing.invites : [],
        dailyTasks: Array.isArray(existing.dailyTasks) ? existing.dailyTasks : [],
        manualLogs: Array.isArray(existing.manualLogs) ? existing.manualLogs : [],
        alerts: Array.isArray(existing.alerts) ? existing.alerts : [],
        deliveredDedupeKeys: Array.isArray(existing.deliveredDedupeKeys) ? existing.deliveredDedupeKeys : [],
        auth:
          existing.auth && typeof existing.auth === 'object'
            ? {
                secret: existing.auth.secret || fallback.auth.secret,
                accounts: Array.isArray(existing.auth.accounts) ? existing.auth.accounts : [],
                officerRequests: Array.isArray(existing.auth.officerRequests) ? existing.auth.officerRequests : [],
                officerCredentials: Array.isArray(existing.auth.officerCredentials) ? existing.auth.officerCredentials : [],
              }
            : fallback.auth,
      };
    }
  } catch (err) {
    console.error('[netlify-api] Failed to read blob state:', err?.message);
  }
  if (!db) {
    db = buildInitialState();
    await store.setJSON(STATE_KEY, db);
  }
  ensureAuthState(db);
  return db;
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

function checkRole(user, minRole) {
  if (!user) {
    return Response.json({ error: `Sign in required (${minRole} role or higher)` }, { status: 401 });
  }
  if (!hasRole(user.role, minRole)) {
    return Response.json({ error: `Forbidden: requires ${minRole} role (you are ${user.role})` }, { status: 403 });
  }
  return null;
}

export default async (req, context) => {
  const url = new URL(req.url);
  const siteUrl = url.origin;
  const method = req.method.toUpperCase();
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api/health' && method === 'GET') {
    return Response.json({ ok: true, platform: 'netlify', time: new Date().toISOString() });
  }

  const store = openStore(context);
  const db = await readDb(store);
  const token = extractBearerToken(req.headers.get('authorization'));
  const user = token ? verifySessionToken(db, token) : null;

  try {
    if (pathname === '/api/state' && method === 'GET') {
      return Response.json(enrichState(db, user));
    }

    // ───────── AUTH & OFFICER EMAIL APPROVAL ─────────

    if (pathname === '/api/auth/me' && method === 'GET') {
      return Response.json({ user: user || null, authMeta: getAuthMeta(db) });
    }

    if (pathname === '/api/auth/setup-admin' && method === 'POST') {
      if (!getAuthMeta(db).needsAdminSetup) {
        return Response.json({ error: 'Admin account already exists. Please sign in.' }, { status: 403 });
      }
      const body = await parseBody(req);
      try {
        const account = createAccountRecord(db, {
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          role: 'admin',
          memberId: body.memberId || null,
        });
        await writeDb(store, db);
        const newToken = signSessionToken(db, account);
        return Response.json(
          { token: newToken, user: sanitizeAccount(account), authMeta: getAuthMeta(db), state: enrichState(db, account) },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await parseBody(req);
      const auth = ensureAuthState(db);
      const cleanUsername = String(body.username || '').trim().toLowerCase();
      const account = auth.accounts.find((a) => a.username === cleanUsername);
      if (!account || !verifyPassword(body.password, account.passwordSalt, account.passwordHash)) {
        return Response.json({ error: 'Invalid username or password' }, { status: 401 });
      }
      await writeDb(store, db);
      const newToken = signSessionToken(db, account);
      return Response.json({ token: newToken, user: sanitizeAccount(account), authMeta: getAuthMeta(db) });
    }

    // Public self-signup — strictly locked to the "user" role, requires valid LeetCode ID!
    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await parseBody(req);
      const cleanName = String(body.displayName || body.username || '').trim();
      const lc = cleanLeetCodeHandle(body.leetcodeUsername);
      const gfg = cleanGfgHandle(body.gfgUsername);

      if (!lc) {
        return Response.json(
          { error: 'Please enter your LeetCode username (or profile URL) to link your account.' },
          { status: 400 }
        );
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
          return Response.json(
            { error: syncResult.leetcode?.message || `Could not verify LeetCode user "${lc}". Check your username and try again.` },
            { status: 400 }
          );
        }

        const account = createAccountRecord(db, {
          username: body.username,
          displayName: cleanName,
          password: body.password,
          role: 'user', // HARDCODED: public signups can NEVER become officer or admin
          memberId: linkedMember.id,
        });

        db.members.push(linkedMember);
        await writeDb(store, db);
        const newToken = signSessionToken(db, account);
        return Response.json(
          {
            token: newToken,
            user: sanitizeAccount(account),
            syncResult,
            authMeta: getAuthMeta(db),
            state: enrichState(db, account),
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    // Self-service: any signed-in user links/updates their own LeetCode (& optional GFG) account
    if (pathname === '/api/auth/me/link-leetcode' && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      const account = auth.accounts.find((a) => a.id === user.id);
      if (!account) return Response.json({ error: 'Account not found' }, { status: 404 });

      const body = await parseBody(req);
      const lc = cleanLeetCodeHandle(body.leetcodeUsername);
      const gfg = cleanGfgHandle(body.gfgUsername);
      const displayName = String(body.displayName || account.displayName || account.username).trim();

      if (!lc) {
        return Response.json(
          { error: 'Please enter a valid LeetCode username or profile URL (e.g. leetcode.com/u/yourname/).' },
          { status: 400 }
        );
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
        if (body.gfgUsername !== undefined) member.gfgUsername = gfg;
        if (displayName) member.name = displayName;
        member.role = account.role;
      }

      const syncResult = await syncMemberLive(member, db.settings.timezone);
      if (!syncResult.leetcode?.ok) {
        return Response.json(
          { error: syncResult.leetcode?.message || `Could not find LeetCode user "${lc}". Check spelling and try again.` },
          { status: 400 }
        );
      }

      if (createdNew) {
        db.members.push(member);
        account.memberId = member.id;
      }

      await writeDb(store, db);
      return Response.json({
        ok: true,
        user: sanitizeAccount(account),
        memberId: member.id,
        syncResult,
        state: enrichState(db, account),
      });
    }

    // Admin: list issued Officer credentials
    if (pathname === '/api/auth/officer-credentials' && method === 'GET') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      return Response.json({
        credentials: ensureAuthState(db).officerCredentials.map(sanitizeCredentialForAdmin),
      });
    }

    // Admin: issue a new one-time Officer credential
    if (pathname === '/api/auth/officer-credentials' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const body = await parseBody(req);
      try {
        const { credential, rawCode } = issueOfficerCredential(db, {
          issuedBy: user.username,
          intendedFor: body.intendedFor || '',
          note: body.note || '',
          customCode: body.customCode || '',
          ttlDays: body.ttlDays || 7,
        });
        await writeDb(store, db);
        return Response.json(
          {
            rawCode,
            credential: sanitizeCredentialForAdmin(credential),
            credentials: ensureAuthState(db).officerCredentials.map(sanitizeCredentialForAdmin),
            state: enrichState(db, user),
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    // Admin: revoke/delete an Officer credential
    const credMatch = pathname.match(/^\/api\/auth\/officer-credentials\/([^/]+)$/);
    if (credMatch && method === 'DELETE') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const id = decodeURIComponent(credMatch[1]);
      const auth = ensureAuthState(db);
      const cred = auth.officerCredentials.find((c) => c.id === id);
      if (!cred) return Response.json({ error: 'Credential not found' }, { status: 404 });
      if (cred.status === 'issued') {
        cred.status = 'revoked';
        cred.resolvedAt = new Date().toISOString();
      } else {
        auth.officerCredentials = auth.officerCredentials.filter((c) => c.id !== id);
      }
      await writeDb(store, db);
      return Response.json({
        credentials: auth.officerCredentials.map(sanitizeCredentialForAdmin),
        state: enrichState(db, user),
      });
    }

    if (pathname === '/api/auth/company-credentials' && method === 'GET') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      return Response.json({
        credentials: auth.companyCredentials.map(sanitizeCredentialForAdmin),
      });
    }

    if (pathname === '/api/auth/company-credentials' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const body = await parseBody(req);
      try {
        const { credential, rawCode } = issueCompanyCredential(db, {
          issuedBy: user.username,
          intendedFor: body.intendedFor || '',
          note: body.note || '',
          customCode: body.customCode || '',
          ttlDays: body.ttlDays || 30,
        });
        await writeDb(store, db);
        return Response.json(
          {
            rawCode,
            credential: sanitizeCredentialForAdmin(credential),
            credentials: ensureAuthState(db).companyCredentials.map(sanitizeCredentialForAdmin),
            state: enrichState(db, user),
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    const compCredMatch = pathname.match(/^\/api\/auth\/company-credentials\/([^/]+)$/);
    if (compCredMatch && method === 'DELETE') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      const id = decodeURIComponent(compCredMatch[1]);
      const cred = auth.companyCredentials.find((c) => c.id === id);
      if (!cred) return Response.json({ error: 'Credential not found' }, { status: 404 });
      if (cred.status === 'issued') {
        cred.status = 'revoked';
        cred.resolvedAt = new Date().toISOString();
      } else {
        auth.companyCredentials = auth.companyCredentials.filter((c) => c.id !== id);
      }
      await writeDb(store, db);
      return Response.json({
        credentials: auth.companyCredentials.map(sanitizeCredentialForAdmin),
        state: enrichState(db, user),
      });
    }

    if (pathname === '/api/auth/company-credentials/redeem' && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      const account = auth.accounts.find((a) => a.id === user.id);
      if (!account) return Response.json({ error: 'Account not found' }, { status: 404 });
      const body = await parseBody(req);
      try {
        const result = redeemCompanyCredential(db, account, body.credentialCode);
        await writeDb(store, db);
        return Response.json({
          user: result.account,
          state: enrichState(db, result.account),
        });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 403 });
      }
    }

    // Redeem Admin-issued Officer credential -> sends verification email to Admin -> Admin verifies -> appointed!
    if (pathname === '/api/auth/officer-credentials/redeem' && method === 'POST') {
      const auth = ensureAuthState(db);
      const body = await parseBody(req);
      const cred = findMatchingIssuedCredential(db, body.credentialCode);
      if (!cred) {
        return Response.json(
          {
            error: 'Invalid, expired, or already-used Officer credential. Ask the Admin (@kavin) for a valid credential.',
          },
          { status: 403 }
        );
      }

      let account = user ? auth.accounts.find((a) => a.id === user.id) : null;
      let newToken = null;
      try {
        if (!account) {
          account = createAccountRecord(db, {
            username: body.username,
            displayName: body.displayName || body.username,
            password: body.password,
            role: 'user',
          });
          newToken = signSessionToken(db, account);
        } else if (account.role === 'admin') {
          return Response.json({ error: 'You are already the sole Admin.' }, { status: 400 });
        } else if (account.role === 'officer') {
          return Response.json({ error: 'You are already an Officer.' }, { status: 400 });
        }
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }

      cred.status = 'awaiting_verification';
      cred.claimedByAccountId = account.id;
      cred.claimedByUsername = account.username;

      const request = createOfficerRequest(db, {
        account,
        requestedBy: account.username,
        reason:
          String(body.reason || '').trim() ||
          (cred.intendedFor ? `Redeemed credential issued for ${cred.intendedFor}` : 'Redeemed Admin-issued Officer credential'),
        credentialId: cred.id,
        credentialHint: cred.codeHint,
      });

      const toEmail = getApprovalEmail(db);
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

      await writeDb(store, db);
      return Response.json(
        { ok: true, token: newToken, user: sanitizeAccount(account), emailStatus: request.emailStatus, state: enrichState(db, account) },
        { status: 201 }
      );
    }

    // Request Officer role (requires valid Admin-issued Officer credential!)
    if (pathname === '/api/auth/request-officer' && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      const account = auth.accounts.find((a) => a.id === user.id);
      if (!account) return Response.json({ error: 'Account not found' }, { status: 404 });
      if (account.role === 'admin') return Response.json({ error: 'You are already the Admin' }, { status: 400 });
      if (account.role === 'officer') return Response.json({ error: 'You already have the Officer role' }, { status: 400 });

      const body = await parseBody(req);
      const cred = findMatchingIssuedCredential(db, body.credentialCode);
      if (!cred) {
        return Response.json(
          { error: 'A valid Officer credential issued by the Admin (@kavin) is required before verification email is sent.' },
          { status: 403 }
        );
      }

      cred.status = 'awaiting_verification';
      cred.claimedByAccountId = account.id;
      cred.claimedByUsername = account.username;

      const request = createOfficerRequest(db, {
        account,
        requestedBy: account.username,
        reason: String(body.reason || '').trim(),
        credentialId: cred.id,
        credentialHint: cred.codeHint,
      });
      const toEmail = getApprovalEmail(db);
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
      await writeDb(store, db);
      return Response.json({ ok: true, emailStatus: request.emailStatus, state: enrichState(db, user) }, { status: 201 });
    }

    // Admin lists Officer approval requests
    if (pathname === '/api/auth/officer-requests' && method === 'GET') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      return Response.json({
        approvalEmail: getApprovalEmail(db),
        requests: auth.officerRequests.map((r) => sanitizeOfficerRequestForAdmin(r, siteUrl)),
      });
    }

    // One-click email approval links (token-verified, 48h expiry)
    const emailActionMatch = pathname.match(/^\/api\/auth\/officer-requests\/([^/]+)\/(approve|deny)$/);
    if (emailActionMatch && method === 'GET') {
      const auth = ensureAuthState(db);
      const reqToken = decodeURIComponent(emailActionMatch[1]);
      const action = emailActionMatch[2];
      const request = auth.officerRequests.find((r) => r.token === reqToken);
      const result = resolveOfficerRequestRecord(db, request, action, 'email');
      if (!result.ok) {
        return new Response(
          renderApprovalHtmlPage({ ok: false, title: 'Approval Link Invalid', message: result.error, siteUrl }),
          { status: result.status, headers: { 'content-type': 'text/html; charset=utf-8' } }
        );
      }
      await recordAlert(db, {
        type: action === 'approve' ? 'safe' : 'warning',
        title:
          action === 'approve'
            ? `${result.account.displayName} approved as Officer!`
            : `Officer request denied for ${result.account.displayName}`,
        message: 'Resolved via Admin email approval link.',
        source: 'email-approval',
      });
      await writeDb(store, db);
      return new Response(
        renderApprovalHtmlPage({
          ok: action === 'approve',
          title: action === 'approve' ? 'Officer Role Approved!' : 'Officer Request Denied',
          message:
            action === 'approve'
              ? `${result.account.displayName} (@${result.account.username}) is now an Officer on CodeSquad.`
              : `${result.account.displayName} (@${result.account.username}) remains a regular User.`,
          siteUrl,
        }),
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
      );
    }

    // Admin resolves Officer request from Roles dashboard
    const resolveMatch = pathname.match(/^\/api\/auth\/officer-requests\/([^/]+)\/resolve$/);
    if (resolveMatch && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const auth = ensureAuthState(db);
      const id = decodeURIComponent(resolveMatch[1]);
      const request = auth.officerRequests.find((r) => r.id === id);
      const body = await parseBody(req);
      const decision = body.decision === 'approve' ? 'approve' : 'deny';
      const result = resolveOfficerRequestRecord(db, request, decision, 'dashboard');
      if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

      await recordAlert(db, {
        type: decision === 'approve' ? 'safe' : 'warning',
        title:
          decision === 'approve'
            ? `${result.account.displayName} approved as Officer!`
            : `Officer request denied for ${result.account.displayName}`,
        message: `Resolved by Admin (@${user.username}) from the Roles tab.`,
        source: 'approval',
      });
      await writeDb(store, db);
      return Response.json({
        result,
        accounts: auth.accounts.map(sanitizeAccount),
        requests: auth.officerRequests.map((r) => sanitizeOfficerRequestForAdmin(r, siteUrl)),
        state: enrichState(db, user),
      });
    }

    if (pathname === '/api/auth/accounts' && method === 'GET') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      return Response.json({ accounts: ensureAuthState(db).accounts.map(sanitizeAccount) });
    }

    if (pathname === '/api/auth/accounts' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const body = await parseBody(req);
      const requestedRole = normalizeRole(body.role);
      try {
        const initialRole = requestedRole === 'officer' ? 'user' : requestedRole;
        const account = createAccountRecord(db, { ...body, role: initialRole });
        let pendingRequest = null;
        if (requestedRole === 'officer') {
          const request = createOfficerRequest(db, {
            account,
            requestedBy: user.username,
            reason: body.reason || 'New Officer account created — awaiting Admin email approval.',
          });
          const toEmail = getApprovalEmail(db);
          request.emailStatus = await sendOfficerApprovalEmail({
            toEmail,
            request,
            siteUrl,
            webhookUrl: db.settings.webhookEnabled ? db.settings.webhookUrl : '',
          });
          pendingRequest = sanitizeOfficerRequestForAdmin(request, siteUrl);
        }
        await writeDb(store, db);
        return Response.json(
          {
            account: sanitizeAccount(account),
            pendingRequest,
            accounts: ensureAuthState(db).accounts.map(sanitizeAccount),
            state: enrichState(db, account),
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    const accountMatch = pathname.match(/^\/api\/auth\/accounts\/([^/]+)$/);
    if (accountMatch && method === 'PATCH') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const id = decodeURIComponent(accountMatch[1]);
      const auth = ensureAuthState(db);
      const account = auth.accounts.find((a) => a.id === id);
      if (!account) return Response.json({ error: 'Account not found' }, { status: 404 });

      let pendingRequest = null;
      const body = await parseBody(req);
      if (body.role !== undefined) {
        const nextRole = normalizeRole(body.role);
        if (nextRole === 'admin' && account.role !== 'admin') {
          return Response.json({ error: 'Only the sole owner (@kavin) can hold the Admin role' }, { status: 403 });
        }
        if (account.role === 'admin' && nextRole !== 'admin') {
          return Response.json({ error: 'The sole Admin account cannot be demoted' }, { status: 400 });
        }
        if (nextRole === 'officer' && account.role !== 'officer') {
          if (body.directApprove === true) {
            account.role = 'officer';
            await recordAlert(db, {
              type: 'safe',
              title: `${account.displayName} appointed as Officer`,
              message: `Directly appointed by sole Admin (@${user.username}).`,
              source: 'admin',
            });
          } else {
            const request = createOfficerRequest(db, {
              account,
              requestedBy: user.username,
              reason: 'Promotion to Officer — awaiting Admin email approval.',
            });
            const toEmail = getApprovalEmail(db);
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
      if (typeof body.displayName === 'string' && body.displayName.trim()) {
        account.displayName = body.displayName.trim().slice(0, 48);
      }
      if (body.memberId !== undefined) {
        account.memberId = body.memberId || null;
      }
      if (body.password) {
        if (String(body.password).length < 4) {
          return Response.json({ error: 'Password must be at least 4 characters' }, { status: 400 });
        }
        const { salt, hash } = hashPassword(body.password);
        account.passwordSalt = salt;
        account.passwordHash = hash;
      }
      if (account.memberId) {
        const linked = db.members.find((m) => m.id === account.memberId);
        if (linked) linked.role = account.role;
      }
      await writeDb(store, db);
      return Response.json({
        account: sanitizeAccount(account),
        pendingRequest,
        accounts: auth.accounts.map(sanitizeAccount),
        state: enrichState(db, account),
      });
    }

    if (accountMatch && method === 'DELETE') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const id = decodeURIComponent(accountMatch[1]);
      const auth = ensureAuthState(db);
      const target = auth.accounts.find((a) => a.id === id);
      if (!target) return Response.json({ error: 'Account not found' }, { status: 404 });
      if (target.id === user.id || target.role === 'admin') {
        return Response.json({ error: 'Cannot delete the sole Admin account' }, { status: 400 });
      }
      auth.accounts = auth.accounts.filter((a) => a.id !== id);
      await writeDb(store, db);
      return Response.json({ accounts: auth.accounts.map(sanitizeAccount), state: enrichState(db, user) });
    }

    // ───────── SQUAD MEMBERS ─────────

    if (pathname === '/api/members' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      const body = await parseBody(req);
      const { name, role, leetcodeUsername, gfgUsername, color, dailyGoalOverride, alertsEnabled, customNote } = body;
      if (!name || !String(name).trim()) return Response.json({ error: 'Name is required' }, { status: 400 });
      if (!String(leetcodeUsername || '').trim() && !String(gfgUsername || '').trim()) {
        return Response.json({ error: 'Provide at least a LeetCode or GeeksforGeeks username' }, { status: 400 });
      }

      const requestedRole = normalizeRole(role);
      const safeRole = requestedRole === 'admin' && user.role !== 'admin' ? 'user' : requestedRole;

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

      let syncResult = null;
      try {
        syncResult = await syncMemberLive(member, db.settings.timezone);
      } catch (err) {
        console.error('[netlify-api] Initial sync failed:', err?.message);
      }

      await writeDb(store, db);
      return Response.json({ memberId: member.id, syncResult, state: enrichState(db, user) }, { status: 201 });
    }

    const memberMatch = pathname.match(/^\/api\/members\/([^/]+)$/);
    if (memberMatch && method === 'PATCH') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const id = decodeURIComponent(memberMatch[1]);
      const member = db.members.find((m) => m.id === id);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const isOfficerOrAdmin = hasRole(user.role, 'officer');
      const isOwnMember = Boolean(user.memberId && user.memberId === member.id);
      if (!isOfficerOrAdmin && !isOwnMember) {
        return Response.json({ error: 'You can only edit your own LeetCode / GFG IDs' }, { status: 403 });
      }

      const prevLc = member.leetcodeUsername || '';
      const prevGfg = member.gfgUsername || '';

      const body = await parseBody(req);
      const allowedFields = isOfficerOrAdmin
        ? ['name', 'leetcodeUsername', 'gfgUsername', 'color', 'alertsEnabled', 'customNote']
        : ['name', 'leetcodeUsername', 'gfgUsername', 'customNote'];
      for (const key of allowedFields) {
        if (body[key] !== undefined) {
          member[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
        }
      }
      if (body.role !== undefined && isOfficerOrAdmin) {
        if (user.role !== 'admin') {
          return Response.json({ error: 'Only Admin can change member roles' }, { status: 403 });
        }
        member.role = normalizeRole(body.role);
      }
      if (body.dailyGoalOverride !== undefined && isOfficerOrAdmin) {
        const val = body.dailyGoalOverride;
        member.dailyGoalOverride = val === '' || val === null || Number(val) <= 0 ? null : Number(val);
      }

      const handlesChanged =
        (member.leetcodeUsername || '') !== prevLc || (member.gfgUsername || '') !== prevGfg;

      let syncResult = null;
      if (handlesChanged && (member.leetcodeUsername || member.gfgUsername)) {
        try {
          syncResult = await syncMemberLive(member, db.settings.timezone);
        } catch (err) {
          console.error('[netlify-api] Post-edit sync failed:', err?.message);
        }
      }

      await writeDb(store, db);
      return Response.json({ syncResult, state: enrichState(db, user) });
    }

    if (memberMatch && method === 'DELETE') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const id = decodeURIComponent(memberMatch[1]);
      const before = db.members.length;
      db.members = db.members.filter((m) => m.id !== id);
      if (db.members.length === before) return Response.json({ error: 'Member not found' }, { status: 404 });
      db.manualLogs = db.manualLogs.filter((l) => l.memberId !== id);
      for (const g of db.groups || []) {
        g.memberIds = (g.memberIds || []).filter((mid) => mid !== id);
      }
      for (const b of db.batches || []) {
        b.memberIds = (b.memberIds || []).filter((mid) => mid !== id);
      }
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    // ───────── BATCHES (Officer & Admin only) ─────────

    if (pathname === '/api/batches' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) {
        return Response.json(
          { error: user ? 'Only Officers and Admins can create Batches (Users can create Groups only)' : 'Sign in as Officer or Admin to create a Batch' },
          { status: user ? 403 : 401 }
        );
      }
      if (!Array.isArray(db.batches)) db.batches = [];
      const body = await parseBody(req);
      if (!body.name || !String(body.name).trim()) {
        return Response.json({ error: 'Batch name is required' }, { status: 400 });
      }
      const batch = {
        id: crypto.randomUUID(),
        name: String(body.name).trim().slice(0, 64),
        description: String(body.description || '').trim().slice(0, 200),
        color: String(body.color || '#6366f1'),
        dailyGoal: body.dailyGoal ? Math.min(20, Math.max(1, Number(body.dailyGoal) || 1)) : null,
        memberIds: Array.isArray(body.memberIds) ? [...new Set(body.memberIds)] : [],
        createdByAccountId: user.id,
        createdByUsername: user.username,
        createdAt: new Date().toISOString(),
      };
      db.batches.unshift(batch);
      await writeDb(store, db);
      return Response.json({ batch, state: enrichState(db, user) }, { status: 201 });
    }

    const batchMatch = pathname.match(/^\/api\/batches\/([^/]+)$/);
    if (batchMatch && method === 'PATCH') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.batches)) db.batches = [];
      const id = decodeURIComponent(batchMatch[1]);
      const batch = db.batches.find((b) => b.id === id);
      if (!batch) return Response.json({ error: 'Batch not found' }, { status: 404 });
      if (user.role !== 'admin' && batch.createdByAccountId && batch.createdByAccountId !== user.id) {
        return Response.json(
          { error: 'Only the Officer who created this Batch or Admin can edit it' },
          { status: 403 }
        );
      }

      const body = await parseBody(req);
      if (typeof body.name === 'string' && body.name.trim()) batch.name = body.name.trim().slice(0, 64);
      if (body.description !== undefined) batch.description = String(body.description || '').trim().slice(0, 200);
      if (typeof body.color === 'string' && body.color.trim()) batch.color = body.color.trim();
      if (body.dailyGoal !== undefined) {
        batch.dailyGoal =
          body.dailyGoal === '' || body.dailyGoal === null ? null : Math.min(20, Math.max(1, Number(body.dailyGoal) || 1));
      }
      if (Array.isArray(body.memberIds)) batch.memberIds = [...new Set(body.memberIds)];

      await writeDb(store, db);
      return Response.json({ batch, state: enrichState(db, user) });
    }

    if (batchMatch && method === 'DELETE') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.batches)) db.batches = [];
      const id = decodeURIComponent(batchMatch[1]);
      const batch = db.batches.find((b) => b.id === id);
      if (!batch) return Response.json({ error: 'Batch not found' }, { status: 404 });
      if (user.role !== 'admin' && batch.createdByAccountId && batch.createdByAccountId !== user.id) {
        return Response.json(
          { error: 'Only the Officer who created this Batch or Admin can delete it' },
          { status: 403 }
        );
      }
      db.batches = db.batches.filter((b) => b.id !== id);
      for (const g of db.groups || []) {
        if (g.batchId === id) g.batchId = null;
      }
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    const batchMemberMatch = pathname.match(/^\/api\/batches\/([^/]+)\/members$/);
    if (batchMemberMatch && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.batches)) db.batches = [];
      const id = decodeURIComponent(batchMemberMatch[1]);
      const batch = db.batches.find((b) => b.id === id);
      if (!batch) return Response.json({ error: 'Batch not found' }, { status: 404 });
      if (user.role !== 'admin' && batch.createdByAccountId && batch.createdByAccountId !== user.id) {
        return Response.json(
          { error: 'Only the Officer who created this Batch or Admin can edit it' },
          { status: 403 }
        );
      }

      const body = await parseBody(req);
      const { action, memberId } = body;
      if (!memberId || !(db.members || []).some((m) => m.id === memberId)) {
        return Response.json({ error: 'Member not found' }, { status: 404 });
      }
      if (!Array.isArray(batch.memberIds)) batch.memberIds = [];

      if (action === 'remove') {
        batch.memberIds = batch.memberIds.filter((mid) => mid !== memberId);
        for (const g of db.groups || []) {
          if (g.batchId === batch.id && Array.isArray(g.memberIds)) {
            g.memberIds = g.memberIds.filter((mid) => mid !== memberId);
          }
        }
      } else if (action === 'add') {
        if (!batch.memberIds.includes(memberId)) batch.memberIds.push(memberId);
      } else {
        return Response.json({ error: 'Action must be "add" or "remove"' }, { status: 400 });
      }

      await writeDb(store, db);
      return Response.json({ batch, state: enrichState(db, user) });
    }

    // ───────── GROUPS (Any User, Officer, or Admin) ─────────

    if (pathname === '/api/groups' && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      if (!Array.isArray(db.groups)) db.groups = [];
      const body = await parseBody(req);
      if (!body.name || !String(body.name).trim()) {
        return Response.json({ error: 'Group name is required' }, { status: 400 });
      }
      const safeBatchId =
        body.batchId && (db.batches || []).some((b) => b.id === body.batchId) ? body.batchId : null;
      const initialMembers = Array.isArray(body.memberIds) ? [...new Set(body.memberIds)] : [];
      if (user.memberId && !initialMembers.includes(user.memberId)) {
        initialMembers.push(user.memberId);
      }
      const group = {
        id: crypto.randomUUID(),
        name: String(body.name).trim().slice(0, 64),
        description: String(body.description || '').trim().slice(0, 200),
        color: String(body.color || '#10b981'),
        batchId: safeBatchId,
        memberIds: initialMembers,
        createdByAccountId: user.id,
        createdByUsername: user.username,
        createdAt: new Date().toISOString(),
      };
      db.groups.unshift(group);
      await writeDb(store, db);
      return Response.json({ group, state: enrichState(db, user) }, { status: 201 });
    }

    const groupMatch = pathname.match(/^\/api\/groups\/([^/]+)$/);
    if (groupMatch && method === 'PATCH') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      if (!Array.isArray(db.groups)) db.groups = [];
      const id = decodeURIComponent(groupMatch[1]);
      const group = db.groups.find((g) => g.id === id);
      if (!group) return Response.json({ error: 'Group not found' }, { status: 404 });
      if (!hasRole(user.role, 'officer') && group.createdByAccountId !== user.id) {
        return Response.json({ error: 'Users can only edit their own groups' }, { status: 403 });
      }

      const body = await parseBody(req);
      if (typeof body.name === 'string' && body.name.trim()) group.name = body.name.trim().slice(0, 64);
      if (body.description !== undefined) group.description = String(body.description || '').trim().slice(0, 200);
      if (typeof body.color === 'string' && body.color.trim()) group.color = body.color.trim();
      if (body.batchId !== undefined) {
        group.batchId = body.batchId && (db.batches || []).some((b) => b.id === body.batchId) ? body.batchId : null;
      }
      if (Array.isArray(body.memberIds)) group.memberIds = [...new Set(body.memberIds)];

      await writeDb(store, db);
      return Response.json({ group, state: enrichState(db, user) });
    }

    if (groupMatch && method === 'DELETE') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      if (!Array.isArray(db.groups)) db.groups = [];
      const id = decodeURIComponent(groupMatch[1]);
      const group = db.groups.find((g) => g.id === id);
      if (!group) return Response.json({ error: 'Group not found' }, { status: 404 });
      if (!hasRole(user.role, 'officer') && group.createdByAccountId !== user.id) {
        return Response.json({ error: 'Users can only delete their own groups' }, { status: 403 });
      }
      db.groups = db.groups.filter((g) => g.id !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    // ───────── SHAREABLE INVITE LINKS (Created by Officer/Admin; anyone can join as User) ─────────

    const validateInvite = (inv) => {
      if (!inv) return { ok: false, status: 404, error: 'Invite link not found' };
      if (inv.status !== 'active') return { ok: false, status: 410, error: 'This invite link has been revoked' };
      if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
        return { ok: false, status: 410, error: 'This invite link has expired' };
      }
      if (inv.maxUses && inv.usesCount >= inv.maxUses) {
        return { ok: false, status: 410, error: 'This invite link has reached its maximum uses' };
      }
      return { ok: true };
    };

    if (pathname === '/api/invites' && method === 'GET') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.invites)) db.invites = [];
      const list = db.invites
        .filter((inv) => user.role === 'admin' || inv.createdByAccountId === user.id)
        .map((inv) => ({
          ...inv,
          url: `${siteUrl}/?invite=${encodeURIComponent(inv.code)}`,
          batchName: (db.batches || []).find((b) => b.id === inv.batchId)?.name || null,
          groupName: (db.groups || []).find((g) => g.id === inv.groupId)?.name || null,
        }));
      return Response.json({ invites: list });
    }

    if (pathname === '/api/invites' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.invites)) db.invites = [];
      const body = await parseBody(req);
      const safeBatchId = body.batchId && (db.batches || []).some((b) => b.id === body.batchId) ? body.batchId : null;
      const safeGroupId = body.groupId && (db.groups || []).some((g) => g.id === body.groupId) ? body.groupId : null;
      const code = crypto.randomBytes(5).toString('hex').toUpperCase();

      const invite = {
        id: crypto.randomUUID(),
        code,
        label: String(body.label || '').trim().slice(0, 64) || 'Squad Invite Link',
        batchId: safeBatchId,
        groupId: safeGroupId,
        maxUses: body.maxUses && Number(body.maxUses) > 0 ? Math.min(500, Number(body.maxUses)) : null,
        usesCount: 0,
        expiresAt: new Date(Date.now() + Math.max(1, Math.min(90, Number(body.ttlDays) || 7)) * 24 * 60 * 60 * 1000).toISOString(),
        status: 'active',
        createdByAccountId: user.id,
        createdByUsername: user.username,
        createdAt: new Date().toISOString(),
      };

      db.invites.unshift(invite);
      if (db.invites.length > 50) db.invites = db.invites.slice(0, 50);
      await writeDb(store, db);

      return Response.json(
        {
          invite: {
            ...invite,
            url: `${siteUrl}/?invite=${encodeURIComponent(invite.code)}`,
            batchName: (db.batches || []).find((b) => b.id === invite.batchId)?.name || null,
            groupName: (db.groups || []).find((g) => g.id === invite.groupId)?.name || null,
          },
        },
        { status: 201 }
      );
    }

    const inviteMatch = pathname.match(/^\/api\/invites\/([^/]+)$/);
    if (inviteMatch && method === 'DELETE') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.invites)) db.invites = [];
      const id = decodeURIComponent(inviteMatch[1]);
      const inv = db.invites.find((i) => i.id === id);
      if (!inv) return Response.json({ error: 'Invite link not found' }, { status: 404 });
      if (user.role !== 'admin' && inv.createdByAccountId !== user.id) {
        return Response.json({ error: 'You can only revoke invite links you created' }, { status: 403 });
      }
      if (inv.status === 'active') {
        inv.status = 'revoked';
      } else {
        db.invites = db.invites.filter((i) => i.id !== id);
      }
      await writeDb(store, db);
      return Response.json({ ok: true });
    }

    const invitePreviewMatch = pathname.match(/^\/api\/invites\/([^/]+)\/preview$/);
    if (invitePreviewMatch && method === 'GET') {
      const code = decodeURIComponent(invitePreviewMatch[1]).trim().toUpperCase();
      const inv = (db.invites || []).find((i) => i.code === code);
      const check = validateInvite(inv);
      if (!check.ok) return Response.json({ valid: false, error: check.error }, { status: check.status });
      return Response.json({
        valid: true,
        code: inv.code,
        label: inv.label,
        invitedBy: inv.createdByUsername,
        batchName: (db.batches || []).find((b) => b.id === inv.batchId)?.name || null,
        groupName: (db.groups || []).find((g) => g.id === inv.groupId)?.name || null,
        squadName: db.settings.squadName || 'CodeSquad',
        expiresAt: inv.expiresAt,
      });
    }

    const inviteAcceptMatch = pathname.match(/^\/api\/invites\/([^/]+)\/accept$/);
    if (inviteAcceptMatch && method === 'POST') {
      const code = decodeURIComponent(inviteAcceptMatch[1]).trim().toUpperCase();
      const inv = (db.invites || []).find((i) => i.code === code);
      const check = validateInvite(inv);
      if (!check.ok) return Response.json({ error: check.error }, { status: check.status });

      const body = await parseBody(req);
      const cleanName = String(body.displayName || body.username || '').trim();
      const lc = cleanLeetCodeHandle(body.leetcodeUsername);
      const gfg = cleanGfgHandle(body.gfgUsername);

      if (!lc) {
        return Response.json(
          { error: 'Please enter your LeetCode username (or profile URL) to link your account.' },
          { status: 400 }
        );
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
          return Response.json(
            { error: syncResult.leetcode?.message || `Could not verify LeetCode user "${lc}". Check your username and try again.` },
            { status: 400 }
          );
        }

        const account = createAccountRecord(db, {
          username: body.username,
          displayName: cleanName,
          password: body.password,
          role: 'user',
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

        await writeDb(store, db);
        const newToken = signSessionToken(db, account);
        return Response.json(
          { token: newToken, user: sanitizeAccount(account), state: enrichState(db, account) },
          { status: 201 }
        );
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
    }

    // ───────── TODAY'S ASSIGNED 2-PROBLEM TASK (Officer/Admin assign; Users complete) ─────────

    if (pathname === '/api/daily-tasks' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.dailyTasks)) db.dailyTasks = [];
      const body = await parseBody(req);
      const safeBatchId =
        body.batchId && (db.batches || []).some((b) => b.id === body.batchId) ? body.batchId : null;
      const targetBatch = safeBatchId ? (db.batches || []).find((b) => b.id === safeBatchId) : null;
      const safeDueTime =
        typeof body.dueTime === 'string' && /^\d{2}:\d{2}$/.test(body.dueTime.trim())
          ? body.dueTime.trim()
          : null;
      const safeDurationDays = Math.min(365, Math.max(1, Math.round(Number(body.durationDays) || 1)));
      const durationLabelMap = { 1: '1 Day', 3: '3 Days', 7: '1 Week', 30: '1 Month', 365: '1 Year' };
      const durationLabel = durationLabelMap[safeDurationDays] || `${safeDurationDays} Days`;
      let cleanedProblems = [];
      try {
        cleanedProblems = (Array.isArray(body.problems) ? body.problems : [])
          .filter((p) => p && String(p.url || '').trim())
          .slice(0, 30)
          .map((p, idx) => {
            const probUrl = String(p.url).trim();
            if (!/^https?:\/\//i.test(probUrl)) {
              throw new Error(`Problem ${idx + 1} link must start with http:// or https://`);
            }
            const parsed = parseProblemLink(probUrl);
            return {
              id: p.id || `p${idx + 1}`,
              title: String(p.title || '').trim() || parsed.inferredTitle || `Problem ${idx + 1}`,
              url: probUrl,
              slug: parsed.slug,
              platform: ['leetcode', 'gfg', 'other'].includes(p.platform) ? p.platform : parsed.platform,
              difficulty: ['Easy', 'Medium', 'Hard'].includes(p.difficulty) ? p.difficulty : 'Medium',
            };
          });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }

      if (cleanedProblems.length === 0) {
        return Response.json({ error: 'Add at least 1 problem link' }, { status: 400 });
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
        existing.title = String(body.title || '').trim().slice(0, 64) || "Today's Challenge";
        existing.problems = cleanedProblems;
        if (!existing.completions || typeof existing.completions !== 'object') existing.completions = {};
        existing.updatedAt = new Date().toISOString();
        existing.assignedByUsername = user.username;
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
          title: String(body.title || '').trim().slice(0, 64) || "Today's Challenge",
          problems: cleanedProblems,
          completions: {},
          assignedByAccountId: user.id,
          assignedByUsername: user.username,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.dailyTasks.unshift(existing);
        if (db.dailyTasks.length > 60) db.dailyTasks = db.dailyTasks.slice(0, 60);
      }

      await recordAlert(db, {
        type: 'warning',
        title: targetBatch
          ? `[${targetBatch.name}] Today's task assigned by @${user.username}!`
          : `Today's task assigned by @${user.username}!`,
        message: cleanedProblems.map((p, i) => `${i + 1}. ${p.title}`).join(' · '),
        source: 'task',
      });

      await writeDb(store, db);
      return Response.json({ task: existing, state: enrichState(db, user) }, { status: 201 });
    }

    const dailyTaskMatch = pathname.match(/^\/api\/daily-tasks\/([^/]+)$/);
    if (dailyTaskMatch && method === 'DELETE') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.dailyTasks)) db.dailyTasks = [];
      const id = decodeURIComponent(dailyTaskMatch[1]);
      db.dailyTasks = db.dailyTasks.filter((t) => t.id !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    if (pathname === '/api/contests' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.contests)) db.contests = [];
      const body = await parseBody(req);
      const safeBatchId =
        body.batchId && (db.batches || []).some((b) => b.id === body.batchId) ? body.batchId : null;
      if (safeBatchId && user.role !== 'admin') {
        const batch = db.batches.find((b) => b.id === safeBatchId);
        if (batch?.createdByAccountId && batch.createdByAccountId !== user.id) {
          return Response.json(
            { error: 'Only the Officer who created this Batch or Admin can launch a contest for it' },
            { status: 403 }
          );
        }
      }
      const safeDuration = Math.min(360, Math.max(10, Math.round(Number(body.durationMinutes) || 60)));
      let cleanedProblems = [];
      try {
        cleanedProblems = (Array.isArray(body.problems) ? body.problems : [])
          .filter((p) => p && String(p.url || '').trim())
          .slice(0, 10)
          .map((p, idx) => {
            const probUrl = String(p.url).trim();
            if (!/^https?:\/\//i.test(probUrl)) {
              throw new Error(`Problem ${idx + 1} link must start with http:// or https://`);
            }
            const parsed = parseProblemLink(probUrl);
            return {
              id: p.id || `c${idx + 1}`,
              title: String(p.title || '').trim() || parsed.inferredTitle || `Problem ${idx + 1}`,
              url: probUrl,
              slug: parsed.slug,
              platform: ['leetcode', 'gfg', 'other'].includes(p.platform) ? p.platform : parsed.platform,
              difficulty: ['Easy', 'Medium', 'Hard'].includes(p.difficulty) ? p.difficulty : 'Medium',
            };
          });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 400 });
      }
      if (cleanedProblems.length === 0) {
        return Response.json({ error: 'Add at least 1 problem to launch a mock contest' }, { status: 400 });
      }

      const now = Date.now();
      const contest = {
        id: crypto.randomUUID(),
        title: String(body.title || '').trim().slice(0, 64) || 'Batch Mock Contest',
        batchId: safeBatchId,
        durationMinutes: safeDuration,
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + safeDuration * 60 * 1000).toISOString(),
        problems: cleanedProblems,
        createdByAccountId: user.id,
        createdByUsername: user.username,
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

      await writeDb(store, db);
      return Response.json({ contest, state: enrichState(db, user) }, { status: 201 });
    }

    const contestMatch = pathname.match(/^\/api\/contests\/([^/]+)$/);
    if (contestMatch && method === 'DELETE') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
      if (!Array.isArray(db.contests)) db.contests = [];
      const id = decodeURIComponent(contestMatch[1]);
      const existing = db.contests.find((c) => c.id === id);
      if (!existing) return Response.json({ error: 'Contest not found' });
      if (user.role !== 'admin' && existing.createdByAccountId && existing.createdByAccountId !== user.id) {
        return Response.json(
          { error: 'Only the Officer who created this contest or Admin can delete it' },
          { status: 403 }
        );
      }
      db.contests = db.contests.filter((c) => c.id !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    const toggleTaskMatch = pathname.match(/^\/api\/daily-tasks\/([^/]+)\/toggle$/);
    if (toggleTaskMatch && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const id = decodeURIComponent(toggleTaskMatch[1]);
      const task = (db.dailyTasks || []).find((t) => t.id === id);
      if (!task) return Response.json({ error: 'Daily task not found' }, { status: 404 });

      const body = await parseBody(req);
      const targetMemberId = body.memberId || user.memberId;
      if (!targetMemberId) {
        return Response.json({ error: 'Link your account to a member card to track task progress' }, { status: 400 });
      }
      if (!canEditMemberLog(user, targetMemberId)) {
        return Response.json({ error: 'Users can only mark their own assigned tasks complete' }, { status: 403 });
      }
      if (!task.problems.some((p) => p.id === body.problemId)) {
        return Response.json({ error: 'Problem not found in this task' }, { status: 404 });
      }

      if (!task.completions || typeof task.completions !== 'object') task.completions = {};
      if (!Array.isArray(task.completions[body.problemId])) task.completions[body.problemId] = [];

      const list = task.completions[body.problemId];
      const idx = list.indexOf(targetMemberId);
      let completed = false;
      if (idx >= 0) {
        list.splice(idx, 1);
        completed = false;
      } else {
        list.push(targetMemberId);
        completed = true;
      }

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
      }

      await writeDb(store, db);
      return Response.json({ completed, state: enrichState(db, user) });
    }

    const syncMemberMatch = pathname.match(/^\/api\/members\/([^/]+)\/sync$/);
    if (syncMemberMatch && method === 'POST') {
      const id = decodeURIComponent(syncMemberMatch[1]);
      const member = db.members.find((m) => m.id === id);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const result = await syncMemberLive(member, db.settings.timezone);
      await evaluateScheduledAlerts(db);
      await writeDb(store, db);
      return Response.json({ result, state: enrichState(db, user) });
    }

    if (pathname === '/api/sync' && method === 'POST') {
      const body = await parseBody(req);
      const isAuto = Boolean(body?.auto);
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
        return Response.json({ results: [], skipped: true, state: enrichState(db, user) });
      }

      const results = await Promise.all(
        targets.map(async (member) => {
          try {
            return await syncMemberLive(member, db.settings.timezone);
          } catch (err) {
            return { id: member.id, name: member.name, error: err?.message };
          }
        })
      );

      db.settings.lastAutoSyncAt = new Date().toISOString();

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
      await writeDb(store, db);
      return Response.json({ results, state: enrichState(db, user) });
    }

    if (pathname === '/api/logs' && method === 'POST') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const body = await parseBody(req);
      const { memberId, platform = 'leetcode', title = '', difficulty = 'Medium' } = body;
      if (!canEditMemberLog(user, memberId)) {
        return Response.json(
          {
            error: user.memberId
              ? 'Users can only log solves for their own linked profile'
              : 'Link this User account to a member card (or ask an Officer/Admin)',
          },
          { status: 403 }
        );
      }

      const member = db.members.find((m) => m.id === memberId);
      if (!member) return Response.json({ error: 'Member not found' }, { status: 404 });

      const todayKey = getDateKey(new Date(), db.settings.timezone);
      const log = {
        id: crypto.randomUUID(),
        memberId,
        createdByAccountId: user.id,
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
      return Response.json({ log, state: enrichState(db, user) }, { status: 201 });
    }

    const logMatch = pathname.match(/^\/api\/logs\/([^/]+)$/);
    if (logMatch && method === 'DELETE') {
      const denied = checkRole(user, 'user');
      if (denied) return denied;
      const id = decodeURIComponent(logMatch[1]);
      const log = db.manualLogs.find((l) => l.id === id);
      if (!log) return Response.json({ error: 'Log not found' }, { status: 404 });
      if (!hasRole(user.role, 'officer') && log.createdByAccountId !== user.id && log.memberId !== user.memberId) {
        return Response.json({ error: 'Only Officers/Admins or the log owner can delete this log' }, { status: 403 });
      }
      db.manualLogs = db.manualLogs.filter((l) => l.id !== id);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    if (pathname === '/api/settings' && method === 'PATCH') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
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
      if (user?.role === 'admin' && typeof body.adminApprovalEmail === 'string' && body.adminApprovalEmail.includes('@')) {
        s.adminApprovalEmail = body.adminApprovalEmail.trim();
      }

      await evaluateScheduledAlerts(db);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    if (pathname === '/api/alerts/trigger' && method === 'POST') {
      const denied = checkRole(user, 'officer');
      if (denied) return denied;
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
        source: user.username,
      });

      await writeDb(store, db);
      return Response.json({ alert: entry, state: enrichState(db, user) }, { status: 201 });
    }

    if (pathname === '/api/alerts/clear' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      db.alerts = [];
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    if (pathname === '/api/demo/clear' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      db.members = db.members.filter((m) => !m.isDemo);
      db.alerts = db.alerts.filter((a) => a.source !== 'demo');
      db.deliveredDedupeKeys = [];
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
    }

    if (pathname === '/api/demo/restore' && method === 'POST') {
      const denied = checkRole(user, 'admin');
      if (denied) return denied;
      const { members, alerts } = createDemoData(db.settings.timezone);
      const existingIds = new Set(db.members.map((m) => m.id));
      for (const m of members) {
        if (!existingIds.has(m.id)) db.members.push(m);
      }
      db.alerts = [...alerts, ...db.alerts].slice(0, 100);
      await writeDb(store, db);
      return Response.json({ state: enrichState(db, user) });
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
