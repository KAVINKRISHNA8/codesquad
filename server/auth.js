import crypto from 'node:crypto';

export const ROLES = ['user', 'officer', 'admin'];
export const SOLE_ADMIN_USERNAME = 'kavin';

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
  // Ensure every member has a role field
  for (const m of db.members || []) {
    if (!ROLES.includes(m.role)) {
      m.role = 'user';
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
  const envSecret =
    (typeof process !== 'undefined' && process.env?.AUTH_SECRET) || null;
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
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName || account.username,
    role: normalizeRole(account.role),
    memberId: account.memberId || null,
    createdAt: account.createdAt,
  };
}

export function getAuthMeta(db) {
  const auth = ensureAuthState(db);
  const adminAccount = auth.accounts.find((a) => a.role === 'admin');
  return {
    needsAdminSetup: !adminAccount,
    soleAdminUsername: adminAccount ? adminAccount.username : SOLE_ADMIN_USERNAME,
    accountCount: auth.accounts.length,
  };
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
  // Keep linked member's displayed role badge in sync
  if (account.memberId) {
    const member = (db.members || []).find((m) => m.id === account.memberId);
    if (member) member.role = account.role;
  }
  return account;
}

export function canEditMemberLog(user, memberId) {
  if (!user) return false;
  if (hasRole(user.role, 'officer')) return true;
  // Regular User can log for their own linked member card
  return Boolean(user.memberId && user.memberId === memberId);
}

export const PERMISSION_MATRIX = [
  { capability: 'View leaderboard, charts, heatmap & alerts', user: true, officer: true, admin: true },
  { capability: 'Sync LeetCode & GFG stats', user: true, officer: true, admin: true },
  { capability: 'Log solves for own linked profile', user: true, officer: true, admin: true },
  { capability: 'Log/delete solves for any friend', user: false, officer: true, admin: true },
  { capability: 'Add & edit squad members', user: false, officer: true, admin: true },
  { capability: 'Send instant alerts / nudges', user: false, officer: true, admin: true },
  { capability: 'Toggle per-member alert rules', user: false, officer: true, admin: true },
  { capability: 'Remove members from squad', user: false, officer: false, admin: true },
  { capability: 'Change global goal, deadline & webhook', user: false, officer: false, admin: true },
  { capability: 'Manage accounts & assign Admin/Officer/User roles', user: false, officer: false, admin: true },
  { capability: 'Clear alert history & demo data', user: false, officer: false, admin: true },
];
