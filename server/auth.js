import crypto from 'node:crypto';

export const ROLES = ['user', 'officer', 'admin'];
export const SOLE_ADMIN_USERNAME = 'kavin';
export const DEFAULT_APPROVAL_EMAIL = 'kavinkrishna2007@gmail.com';

export const ROLE_RANK = {
  user: 1,
  officer: 2,
  admin: 3,
};

export function hasRole(userRole, requiredRole) {
  return (ROLE_RANK[userRole] || 0) >= (ROLE_RANK[requiredRole] || 99);
}

export function normalizeRole(role) {
  const r = String(role || 'user').toLowerCase().trim();
  return ROLES.includes(r) ? r : 'user';
}

export function getEnv(name) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.Netlify?.env?.get) {
      const val = globalThis.Netlify.env.get(name);
      if (val) return val;
    }
  } catch {
    // ignore
  }
  try {
    if (typeof process !== 'undefined' && process.env?.[name]) {
      return process.env[name];
    }
  } catch {
    // ignore
  }
  return '';
}

export function ensureAuthState(db) {
  if (!db.auth || typeof db.auth !== 'object') {
    db.auth = {};
  }
  if (!db.auth.secret) {
    db.auth.secret = crypto.randomBytes(32).toString('hex');
  }
  if (!Array.isArray(db.auth.accounts)) {
    db.auth.accounts = [];
  }
  if (!Array.isArray(db.auth.officerRequests)) {
    db.auth.officerRequests = [];
  }
  if (!Array.isArray(db.auth.officerCredentials)) {
    db.auth.officerCredentials = [];
  }
  if (!Array.isArray(db.auth.companyCredentials)) {
    db.auth.companyCredentials = [];
  }
  for (const m of db.members || []) {
    if (!ROLES.includes(m.role)) {
      m.role = 'user';
    }
  }
  const hasAdmin = db.auth.accounts.some((a) => normalizeRole(a.role) === 'admin');
  if (!hasAdmin) {
    const defaultPass = getEnv('ADMIN_DEFAULT_PASSWORD') || 'pass8';
    const { salt, hash } = hashPassword(defaultPass);
    const existingKavin = db.auth.accounts.find(
      (a) => String(a.username || '').toLowerCase() === SOLE_ADMIN_USERNAME
    );
    if (existingKavin) {
      existingKavin.role = 'admin';
      existingKavin.companyAccess = true;
    } else {
      db.auth.accounts.unshift({
        id: crypto.randomUUID(),
        username: SOLE_ADMIN_USERNAME,
        displayName: 'Kavin Krishna',
        role: 'admin',
        companyAccess: true,
        memberId: null,
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: new Date().toISOString(),
      });
    }
  }
  return db.auth;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getSigningSecret(db) {
  const envSecret = getEnv('AUTH_SECRET');
  if (envSecret && envSecret.length >= 16) return envSecret;
  return ensureAuthState(db).secret;
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signSessionToken(db, account, ttlDays = 14) {
  const secret = getSigningSecret(db);
  const payload = {
    sub: account.id,
    username: account.username,
    role: account.role,
    exp: Date.now() + ttlDays * 24 * 60 * 60 * 1000,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(db, token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const secret = getSigningSecret(db);
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const payload = JSON.parse(fromBase64Url(encoded));
    if (!payload.exp || payload.exp < Date.now()) return null;
    const auth = ensureAuthState(db);
    const account = auth.accounts.find((a) => a.id === payload.sub);
    if (!account) return null;
    return sanitizeAccount(account);
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function sanitizeAccount(account) {
  if (!account) return null;
  const role = normalizeRole(account.role);
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName || account.username,
    role,
    hasCompanyAccess: role === 'admin' || Boolean(account.companyAccess),
    memberId: account.memberId || null,
    createdAt: account.createdAt,
  };
}

export function getApprovalEmail(db) {
  return (
    getEnv('ADMIN_APPROVAL_EMAIL') ||
    db?.settings?.adminApprovalEmail ||
    DEFAULT_APPROVAL_EMAIL
  );
}

export function isEmailProviderConfigured() {
  return Boolean(getEnv('RESEND_API_KEY'));
}

export function getAuthMeta(db) {
  const auth = ensureAuthState(db);
  const adminAccount = auth.accounts.find((a) => a.role === 'admin');
  const pendingOfficerCount = auth.officerRequests.filter((r) => r.status === 'pending').length;
  const activeCredentialCount = auth.officerCredentials.filter(
    (c) => c.status === 'issued' && new Date(c.expiresAt).getTime() > Date.now()
  ).length;
  return {
    needsAdminSetup: !adminAccount,
    soleAdminUsername: adminAccount ? adminAccount.username : SOLE_ADMIN_USERNAME,
    accountCount: auth.accounts.length,
    pendingOfficerCount,
    activeCredentialCount,
    approvalEmail: getApprovalEmail(db),
    emailProviderConfigured: isEmailProviderConfigured(),
  };
}

function generateOfficerCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () =>
    Array.from(crypto.randomBytes(4))
      .map((b) => chars[b % chars.length])
      .join('');
  return `OFF-${seg()}-${seg()}`;
}

export function issueOfficerCredential(db, { issuedBy, intendedFor = '', note = '', customCode = '', ttlDays = 7 }) {
  const auth = ensureAuthState(db);
  const rawCode = String(customCode || '').trim().toUpperCase() || generateOfficerCode();
  if (rawCode.length < 6 || rawCode.length > 32) {
    throw new Error('Credential code must be 6–32 characters');
  }

  // Ensure code is not duplicated among active/pending credentials
  for (const existing of auth.officerCredentials) {
    if (existing.status === 'issued' && verifyPassword(rawCode, existing.codeSalt, existing.codeHash)) {
      throw new Error('That credential code is already active. Choose another or auto-generate.');
    }
  }

  const { salt, hash } = hashPassword(rawCode);
  const credential = {
    id: crypto.randomUUID(),
    codeHint: `${rawCode.slice(0, 4)}••••${rawCode.slice(-3)}`,
    codeSalt: salt,
    codeHash: hash,
    intendedFor: String(intendedFor || '').trim().slice(0, 60),
    note: String(note || '').trim().slice(0, 200),
    issuedBy: issuedBy || SOLE_ADMIN_USERNAME,
    status: 'issued', // 'issued' | 'awaiting_verification' | 'appointed' | 'revoked' | 'rejected'
    claimedByAccountId: null,
    claimedByUsername: null,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + Math.max(1, Number(ttlDays) || 7) * 24 * 60 * 60 * 1000).toISOString(),
    resolvedAt: null,
  };

  auth.officerCredentials.unshift(credential);
  if (auth.officerCredentials.length > 50) {
    auth.officerCredentials = auth.officerCredentials.slice(0, 50);
  }
  return { credential, rawCode };
}

export function findMatchingIssuedCredential(db, rawCode) {
  const auth = ensureAuthState(db);
  const normalized = String(rawCode || '').trim().toUpperCase();
  if (!normalized) return null;
  const now = Date.now();
  return (
    auth.officerCredentials.find(
      (c) =>
        c.status === 'issued' &&
        new Date(c.expiresAt).getTime() > now &&
        verifyPassword(normalized, c.codeSalt, c.codeHash)
    ) || null
  );
}

export function sanitizeCredentialForAdmin(c) {
  return {
    id: c.id,
    codeHint: c.codeHint,
    intendedFor: c.intendedFor,
    note: c.note,
    issuedBy: c.issuedBy,
    status: c.status,
    claimedByUsername: c.claimedByUsername,
    createdAt: c.createdAt,
    expiresAt: c.expiresAt,
    resolvedAt: c.resolvedAt,
  };
}

function generateCompanyCode() {
  const part1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const part2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CSQ-COMP-${part1}-${part2}`;
}

export function issueCompanyCredential(db, { issuedBy, intendedFor = '', note = '', customCode = '', ttlDays = 30 }) {
  const auth = ensureAuthState(db);
  const rawCode = String(customCode || '').trim().toUpperCase() || generateCompanyCode();
  if (rawCode.length < 6 || rawCode.length > 32) {
    throw new Error('Credential code must be 6–32 characters');
  }
  for (const existing of auth.companyCredentials) {
    if (existing.status === 'issued' && verifyPassword(rawCode, existing.codeSalt, existing.codeHash)) {
      throw new Error('That credential code is already active. Choose another or auto-generate.');
    }
  }

  const { salt, hash } = hashPassword(rawCode);
  const credential = {
    id: crypto.randomUUID(),
    codeHint: `${rawCode.slice(0, 4)}••••${rawCode.slice(-3)}`,
    codeSalt: salt,
    codeHash: hash,
    intendedFor: String(intendedFor || '').trim().slice(0, 60),
    note: String(note || '').trim().slice(0, 200),
    issuedBy: issuedBy || SOLE_ADMIN_USERNAME,
    status: 'issued', // 'issued' | 'used' | 'revoked'
    claimedByAccountId: null,
    claimedByUsername: null,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + Math.max(1, Number(ttlDays) || 30) * 24 * 60 * 60 * 1000).toISOString(),
    resolvedAt: null,
  };

  auth.companyCredentials.unshift(credential);
  if (auth.companyCredentials.length > 50) {
    auth.companyCredentials = auth.companyCredentials.slice(0, 50);
  }
  return { credential, rawCode };
}

export function redeemCompanyCredential(db, account, rawCode) {
  const auth = ensureAuthState(db);
  if (!account) throw new Error('Sign in required to redeem a Company credential.');
  const normalized = String(rawCode || '').trim().toUpperCase();
  if (!normalized) throw new Error('Enter the Admin-issued Company credential.');
  const now = Date.now();
  const cred = auth.companyCredentials.find(
    (c) =>
      c.status === 'issued' &&
      new Date(c.expiresAt).getTime() > now &&
      verifyPassword(normalized, c.codeSalt, c.codeHash)
  );
  if (!cred) {
    throw new Error('Invalid, expired, or already-used Company credential. Ask the Admin (@kavin) for a valid credential.');
  }

  cred.status = 'used';
  cred.claimedByAccountId = account.id;
  cred.claimedByUsername = account.username;
  cred.resolvedAt = new Date().toISOString();

  account.companyAccess = true;
  account.companyAccessGrantedAt = new Date().toISOString();
  return { credential: cred, account: sanitizeAccount(account) };
}

export function createAccountRecord(db, { username, displayName, password, role = 'user', memberId = null }) {
  const auth = ensureAuthState(db);
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUsername)) {
    throw new Error('Username must be 3–32 chars (letters, numbers, _, ., -)');
  }
  if (!password || String(password).length < 4) {
    throw new Error('Password must be at least 4 characters');
  }
  if (auth.accounts.some((a) => a.username === cleanUsername)) {
    throw new Error(`Username "${cleanUsername}" is already taken`);
  }

  const requestedRole = normalizeRole(role);
  const existingAdmin = auth.accounts.find((a) => a.role === 'admin');
  if (requestedRole === 'admin' && existingAdmin) {
    throw new Error(`Only "${existingAdmin.username}" can hold the Admin role. Choose Officer or User.`);
  }
  if (requestedRole === 'admin' && !existingAdmin && cleanUsername !== SOLE_ADMIN_USERNAME) {
    throw new Error(`Only "${SOLE_ADMIN_USERNAME}" can claim the sole Admin role.`);
  }

  const { salt, hash } = hashPassword(password);
  const account = {
    id: crypto.randomUUID(),
    username: cleanUsername,
    displayName: String(displayName || cleanUsername).trim().slice(0, 48),
    role: requestedRole,
    memberId: memberId || null,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };

  auth.accounts.push(account);
  if (account.memberId) {
    const member = (db.members || []).find((m) => m.id === account.memberId);
    if (member) member.role = account.role;
  }
  return account;
}

export function createOfficerRequest(db, { account, requestedBy = null, reason = '', credentialId = null, credentialHint = null }) {
  const auth = ensureAuthState(db);
  for (const r of auth.officerRequests) {
    if (r.accountId === account.id && r.status === 'pending') {
      r.status = 'superseded';
      r.resolvedAt = new Date().toISOString();
    }
  }

  const request = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(24).toString('hex'),
    accountId: account.id,
    username: account.username,
    displayName: account.displayName || account.username,
    requestedBy: requestedBy || account.username,
    reason: String(reason || '').trim().slice(0, 280),
    credentialId: credentialId || null,
    credentialHint: credentialHint || null,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    resolvedAt: null,
    resolvedVia: null,
    emailStatus: { sent: false, provider: null, message: 'Not dispatched yet' },
  };

  auth.officerRequests.unshift(request);
  if (auth.officerRequests.length > 50) {
    auth.officerRequests = auth.officerRequests.slice(0, 50);
  }
  return request;
}

export function sanitizeOfficerRequestForAdmin(r, siteUrl = '') {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  return {
    id: r.id,
    accountId: r.accountId,
    username: r.username,
    displayName: r.displayName,
    requestedBy: r.requestedBy,
    reason: r.reason,
    status: r.status,
    credentialHint: r.credentialHint || null,
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    resolvedAt: r.resolvedAt,
    resolvedVia: r.resolvedVia,
    emailStatus: r.emailStatus,
    approveUrl: base ? `${base}/api/auth/officer-requests/${r.token}/approve` : `/api/auth/officer-requests/${r.token}/approve`,
    denyUrl: base ? `${base}/api/auth/officer-requests/${r.token}/deny` : `/api/auth/officer-requests/${r.token}/deny`,
  };
}

export function resolveOfficerRequestRecord(db, request, decision, via = 'dashboard') {
  const auth = ensureAuthState(db);
  if (!request) return { ok: false, status: 404, error: 'Approval request not found' };
  if (request.status !== 'pending') {
    return { ok: false, status: 409, error: `This request was already ${request.status}` };
  }
  if (new Date(request.expiresAt).getTime() < Date.now()) {
    request.status = 'expired';
    request.resolvedAt = new Date().toISOString();
    return { ok: false, status: 410, error: 'This approval link has expired (48h limit)' };
  }

  const account = auth.accounts.find((a) => a.id === request.accountId);
  if (!account) {
    request.status = 'denied';
    request.resolvedAt = new Date().toISOString();
    return { ok: false, status: 404, error: 'Associated account no longer exists' };
  }
  if (account.role === 'admin') {
    return { ok: false, status: 400, error: 'Cannot modify the sole Admin role' };
  }

  if (decision === 'approve') {
    account.role = 'officer';
    if (account.memberId) {
      const linked = (db.members || []).find((m) => m.id === account.memberId);
      if (linked) linked.role = 'officer';
    }
    request.status = 'approved';
    if (request.credentialId) {
      const cred = auth.officerCredentials.find((c) => c.id === request.credentialId);
      if (cred) {
        cred.status = 'appointed';
        cred.resolvedAt = new Date().toISOString();
      }
    }
  } else {
    account.role = 'user';
    if (account.memberId) {
      const linked = (db.members || []).find((m) => m.id === account.memberId);
      if (linked) linked.role = 'user';
    }
    request.status = 'denied';
    if (request.credentialId) {
      const cred = auth.officerCredentials.find((c) => c.id === request.credentialId);
      if (cred) {
        cred.status = 'rejected';
        cred.resolvedAt = new Date().toISOString();
      }
    }
  }

  request.resolvedAt = new Date().toISOString();
  request.resolvedVia = via;
  return { ok: true, decision: request.status, account: sanitizeAccount(account), request };
}

export async function sendOfficerApprovalEmail({ toEmail, request, siteUrl, webhookUrl = '' }) {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  const approveUrl = `${base}/api/auth/officer-requests/${request.token}/approve`;
  const denyUrl = `${base}/api/auth/officer-requests/${request.token}/deny`;
  const resendApiKey = getEnv('RESEND_API_KEY');
  const fromEmail = getEnv('RESEND_FROM_EMAIL') || 'CodeSquad <onboarding@resend.dev>';

  const subject = `[CodeSquad] Verify & Appoint Officer: ${request.displayName} (@${request.username})`;
  const html = `
    <div style="font-family:Inter,system-ui,sans-serif;background:#020617;color:#f1f5f9;padding:28px;border-radius:16px;max-width:520px;margin:0 auto;">
      <h2 style="margin:0 0 8px;color:#38bdf8;">Verify Officer Credential &amp; Appoint</h2>
      <p style="margin:0 0 14px;color:#cbd5e1;font-size:14px;">
        <strong>${request.displayName}</strong> (<code style="color:#f8fafc;">@${request.username}</code>) redeemed an Admin-issued Officer credential and is waiting for your verification to be appointed as <strong>Officer</strong>.
      </p>
      ${request.credentialHint ? `<p style="margin:0 0 12px;font-size:12px;color:#94a3b8;">Credential used: <code style="color:#fbbf24;background:#0f172a;padding:3px 7px;border-radius:6px;">${request.credentialHint}</code></p>` : ''}
      ${request.reason ? `<p style="margin:0 0 18px;padding:10px 12px;background:#0f172a;border-left:3px solid #38bdf8;font-size:13px;color:#e2e8f0;">"${request.reason}"</p>` : ''}
      <div style="margin:22px 0;">
        <a href="${approveUrl}" style="display:inline-block;background:#10b981;color:#020617;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;margin-right:10px;">Verify &amp; Appoint Officer</a>
        <a href="${denyUrl}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;">Reject</a>
      </div>
      <p style="margin:14px 0 0;color:#64748b;font-size:11px;">
        Only the sole Admin (${SOLE_ADMIN_USERNAME}) receives this verification link. Once verified, the credential is permanently consumed. Expires in 48 hours.
      </p>
    </div>
  `;

  // Primary: Resend API (free tier, zero SMTP setup)
  if (resendApiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) {
        return {
          sent: true,
          provider: 'resend',
          message: `Approval email sent to ${toEmail}`,
        };
      }
      const errText = await res.text().catch(() => '');
      return {
        sent: false,
        provider: 'resend',
        message: `Resend error (${res.status}): ${errText.slice(0, 120)}`,
      };
    } catch (err) {
      return {
        sent: false,
        provider: 'resend',
        message: `Resend request failed: ${err.message}`,
      };
    }
  }

  // Secondary fallback: Webhook notification if enabled (e.g. Discord/Slack/Make/Zapier email relay)
  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    try {
      const isDiscord = webhookUrl.includes('discord.com/api/webhooks') || webhookUrl.includes('discordapp.com/api/webhooks');
      const payload = isDiscord
        ? {
            content: `**Officer Role Approval Needed**\n**${request.displayName}** (@${request.username})${request.reason ? `\nReason: ${request.reason}` : ''}\nApprove: ${approveUrl}\nDeny: ${denyUrl}`,
          }
        : {
            text: `Officer approval needed for ${request.displayName} (@${request.username})\nApprove: ${approveUrl}\nDeny: ${denyUrl}`,
            toEmail,
            approveUrl,
            denyUrl,
            request: { id: request.id, username: request.username, displayName: request.displayName, reason: request.reason },
          };
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        return {
          sent: true,
          provider: 'webhook',
          message: 'Approval links sent via configured webhook (add RESEND_API_KEY for direct email)',
        };
      }
    } catch {
      // fall through
    }
  }

  return {
    sent: false,
    provider: 'pending-config',
    message: `Approval queued for ${toEmail}. Add RESEND_API_KEY on Netlify to send inbox emails automatically — you can also approve directly in Roles tab.`,
  };
}

export function renderApprovalHtmlPage({ ok, title, message, siteUrl }) {
  const accent = ok ? '#10b981' : '#f43f5e';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — CodeSquad</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#020617;color:#f1f5f9;font-family:Inter,system-ui,sans-serif;padding:24px;">
  <div style="max-width:440px;width:100%;background:#0f172a;border:1px solid #1e293b;border-radius:16px;padding:28px;text-align:center;">
    <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:12px;background:${accent}22;color:${accent};font-size:24px;margin-bottom:14px;">
      ${ok ? '✓' : '!'}
    </div>
    <h1 style="margin:0 0 8px;font-size:20px;">${title}</h1>
    <p style="margin:0 0 22px;color:#cbd5e1;font-size:14px;line-height:1.5;">${message}</p>
    <a href="${siteUrl || '/'}" style="display:inline-block;background:#10b981;color:#020617;text-decoration:none;font-weight:700;font-size:13px;padding:10px 20px;border-radius:10px;">
      Open CodeSquad
    </a>
  </div>
</body>
</html>`;
}

export function canEditMemberLog(user, memberId) {
  if (!user) return false;
  if (hasRole(user.role, 'officer')) return true;
  return Boolean(user.memberId && user.memberId === memberId);
}

export const PERMISSION_MATRIX = [
  { capability: 'View leaderboard, charts, heatmap & alerts', user: true, officer: true, admin: true },
  { capability: 'Sync LeetCode & GFG stats', user: true, officer: true, admin: true },
  { capability: 'Log solves for own linked profile', user: true, officer: true, admin: true },
  { capability: 'Create & manage own Groups', user: true, officer: true, admin: true },
  { capability: 'Create & manage Batches (with multiple Groups)', user: false, officer: true, admin: true },
  { capability: 'Assign daily problem links (2 or more)', user: false, officer: true, admin: true },
  { capability: 'Generate shareable invite links for new members', user: false, officer: true, admin: true },
  { capability: 'Request Officer role (requires Admin email approval)', user: true, officer: false, admin: false },
  { capability: 'Log/delete solves for any friend', user: false, officer: true, admin: true },
  { capability: 'Add & edit squad members', user: false, officer: true, admin: true },
  { capability: 'Send instant alerts / nudges', user: false, officer: true, admin: true },
  { capability: 'Toggle per-member alert rules', user: false, officer: true, admin: true },
  { capability: 'Remove members from squad', user: false, officer: false, admin: true },
  { capability: 'Change global goal, deadline & webhook', user: false, officer: false, admin: true },
  { capability: 'Manage accounts & approve Officer requests', user: false, officer: false, admin: true },
  { capability: 'Clear alert history & demo data', user: false, officer: false, admin: true },
];
