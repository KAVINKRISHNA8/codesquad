async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getState: () => request('/api/state'),
  addMember: (payload) => request('/api/members', { method: 'POST', body: JSON.stringify(payload) }),
  updateMember: (id, payload) => request(`/api/members/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMember: (id) => request(`/api/members/${id}`, { method: 'DELETE' }),
  syncMember: (id) => request(`/api/members/${id}/sync`, { method: 'POST' }),
  syncAll: () => request('/api/sync', { method: 'POST' }),
  logSolve: (payload) => request('/api/logs', { method: 'POST', body: JSON.stringify(payload) }),
  deleteLog: (id) => request(`/api/logs/${id}`, { method: 'DELETE' }),
  updateSettings: (payload) => request('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  triggerAlert: (payload) => request('/api/alerts/trigger', { method: 'POST', body: JSON.stringify(payload || {}) }),
  clearAlerts: () => request('/api/alerts/clear', { method: 'POST' }),
  clearDemo: () => request('/api/demo/clear', { method: 'POST' }),
  restoreDemo: () => request('/api/demo/restore', { method: 'POST' }),
};
