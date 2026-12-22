const TOKEN_KEY = 'codesquad_auth_token';

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request(url, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getState: () => request('/api/state'),
  // Auth & RBAC
  me: () => request('/api/auth/me'),
  setupAdmin: (payload) => request('/api/auth/setup-admin', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  linkMyLeetCode: (payload) => request('/api/auth/me/link-leetcode', { method: 'POST', body: JSON.stringify(payload) }),
  listAccounts: () => request('/api/auth/accounts'),
  createAccount: (payload) => request('/api/auth/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  updateAccount: (id, payload) => request(`/api/auth/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAccount: (id) => request(`/api/auth/accounts/${id}`, { method: 'DELETE' }),
  requestOfficer: (payload) => request('/api/auth/request-officer', { method: 'POST', body: JSON.stringify(payload || {}) }),
  listOfficerRequests: () => request('/api/auth/officer-requests'),
  resolveOfficerRequest: (id, decision) =>
    request(`/api/auth/officer-requests/${id}/resolve`, { method: 'POST', body: JSON.stringify({ decision }) }),
  listOfficerCredentials: () => request('/api/auth/officer-credentials'),
  issueOfficerCredential: (payload) =>
    request('/api/auth/officer-credentials', { method: 'POST', body: JSON.stringify(payload || {}) }),
  revokeOfficerCredential: (id) =>
    request(`/api/auth/officer-credentials/${id}`, { method: 'DELETE' }),
  redeemOfficerCredential: (payload) =>
    request('/api/auth/officer-credentials/redeem', { method: 'POST', body: JSON.stringify(payload || {}) }),
  listCompanyCredentials: () => request('/api/auth/company-credentials'),
  issueCompanyCredential: (payload) =>
    request('/api/auth/company-credentials', { method: 'POST', body: JSON.stringify(payload || {}) }),
  revokeCompanyCredential: (id) =>
    request(`/api/auth/company-credentials/${id}`, { method: 'DELETE' }),
  redeemCompanyCredential: (credentialCode) =>
    request('/api/auth/company-credentials/redeem', { method: 'POST', body: JSON.stringify({ credentialCode }) }),
  // Squad
  addMember: (payload) => request('/api/members', { method: 'POST', body: JSON.stringify(payload) }),
  updateMember: (id, payload) => request(`/api/members/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMember: (id) => request(`/api/members/${id}`, { method: 'DELETE' }),
  syncMember: (id) => request(`/api/members/${id}/sync`, { method: 'POST' }),
  syncAll: (payload = {}) => request('/api/sync', { method: 'POST', body: JSON.stringify(payload) }),
  logSolve: (payload) => request('/api/logs', { method: 'POST', body: JSON.stringify(payload) }),
  deleteLog: (id) => request(`/api/logs/${id}`, { method: 'DELETE' }),
  updateSettings: (payload) => request('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  triggerAlert: (payload) => request('/api/alerts/trigger', { method: 'POST', body: JSON.stringify(payload || {}) }),
  clearAlerts: () => request('/api/alerts/clear', { method: 'POST' }),
  clearDemo: () => request('/api/demo/clear', { method: 'POST' }),
  restoreDemo: () => request('/api/demo/restore', { method: 'POST' }),
  // Batches (Officer / Admin only) & Groups (Any User)
  createBatch: (payload) => request('/api/batches', { method: 'POST', body: JSON.stringify(payload) }),
  updateBatch: (id, payload) => request(`/api/batches/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteBatch: (id) => request(`/api/batches/${id}`, { method: 'DELETE' }),
  updateBatchMember: (batchId, action, memberId) =>
    request(`/api/batches/${batchId}/members`, { method: 'POST', body: JSON.stringify({ action, memberId }) }),
  createGroup: (payload) => request('/api/groups', { method: 'POST', body: JSON.stringify(payload) }),
  updateGroup: (id, payload) => request(`/api/groups/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteGroup: (id) => request(`/api/groups/${id}`, { method: 'DELETE' }),
  // Timed Batch Mock Contests
  createContest: (payload) => request('/api/contests', { method: 'POST', body: JSON.stringify(payload) }),
  deleteContest: (id) => request(`/api/contests/${id}`, { method: 'DELETE' }),
  // Shareable Invite Links (Officer / Admin generate; anyone joins as User)
  listInvites: () => request('/api/invites'),
  createInvite: (payload) => request('/api/invites', { method: 'POST', body: JSON.stringify(payload || {}) }),
  revokeInvite: (id) => request(`/api/invites/${id}`, { method: 'DELETE' }),
  previewInvite: (code) => request(`/api/invites/${encodeURIComponent(code)}/preview`),
  acceptInvite: (code, payload) =>
    request(`/api/invites/${encodeURIComponent(code)}/accept`, { method: 'POST', body: JSON.stringify(payload || {}) }),
  // Today's 2-Problem Assigned Task
  saveDailyTask: (payload) => request('/api/daily-tasks', { method: 'POST', body: JSON.stringify(payload || {}) }),
  deleteDailyTask: (id) => request(`/api/daily-tasks/${id}`, { method: 'DELETE' }),
  toggleDailyTask: (id, payload) =>
    request(`/api/daily-tasks/${id}/toggle`, { method: 'POST', body: JSON.stringify(payload || {}) }),
};
