import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Shield,
  User,
  Check,
  Minus,
  Plus,
  Trash2,
  KeyRound,
  LogIn,
  LogOut,
  Loader2,
  Users,
} from 'lucide-react';
import { ROLE_META, hasRole } from '../lib/roles.js';
import { api } from '../lib/api.js';

export default function RolesView({ state, currentUser, onOpenAuth, onLogout, onAccountsChanged, showToast }) {
  const { members, authMeta, permissionMatrix = [] } = state;
  const isAdmin = hasRole(currentUser?.role, 'admin');

  const [accounts, setAccounts] = useState([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [memberId, setMemberId] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      setAccounts([]);
      return;
    }
    let active = true;
    setLoadingAccounts(true);
    api
      .listAccounts()
      .then((res) => {
        if (active) setAccounts(res.accounts || []);
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => {
        if (active) setLoadingAccounts(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, currentUser?.id, showToast]);

  async function handleCreateAccount(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createAccount({
        username: username.trim(),
        displayName: displayName.trim() || username.trim(),
        password,
        role,
        memberId: memberId || null,
      });
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('user');
      setMemberId('');
      showToast(`Created ${res.account.role.toUpperCase()} account "${res.account.username}"`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateAccount(id, patch) {
    try {
      const res = await api.updateAccount(id, patch);
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      showToast('Updated account role/settings', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleResetPassword(acc) {
    const next = window.prompt(`Enter a new password for "${acc.username}" (min 4 characters):`);
    if (!next) return;
    await handleUpdateAccount(acc.id, { password: next });
  }

  async function handleDeleteAccount(acc) {
    if (!window.confirm(`Delete account "${acc.username}"?`)) return;
    try {
      const res = await api.deleteAccount(acc.id);
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      showToast(`Deleted account "${acc.username}"`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  const activeMeta = currentUser ? ROLE_META[currentUser.role] : null;
  const ActiveIcon = activeMeta?.icon || KeyRound;

  return (
    <div className="space-y-6">
      {/* Current Session Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                activeMeta ? activeMeta.badgeClasses : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
            >
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">
                  {currentUser ? `${currentUser.displayName} (@${currentUser.username})` : 'Viewing as Guest'}
                </h2>
                {activeMeta && (
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${activeMeta.badgeClasses}`}>
                    {activeMeta.label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {currentUser
                  ? activeMeta.description
                  : authMeta?.needsAdminSetup
                  ? 'No Admin exists yet — claim the first Admin account to unlock role management, member editing, and alert settings.'
                  : 'Sign in with your Admin, Officer, or User account to unlock your role actions.'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            {currentUser ? (
              <button
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                onClick={onOpenAuth}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-slate-950 transition ${
                  authMeta?.needsAdminSetup ? 'bg-purple-400 hover:bg-purple-300' : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                {authMeta?.needsAdminSetup ? <ShieldCheck className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />}
                {authMeta?.needsAdminSetup ? 'Set Up Admin' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Role Cards Overview */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          { key: 'admin', Icon: ShieldCheck, accent: 'border-purple-500/35 bg-purple-500/5' },
          { key: 'officer', Icon: Shield, accent: 'border-sky-500/35 bg-sky-500/5' },
          { key: 'user', Icon: User, accent: 'border-slate-700 bg-slate-900/60' },
        ].map(({ key, Icon, accent }) => {
          const meta = ROLE_META[key];
          return (
            <div key={key} className={`rounded-2xl border p-4 ${accent}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase ${meta.badgeClasses}`}>
                  <Icon className="h-3 w-3" />
                  {meta.label}
                </span>
                {currentUser?.role === key && (
                  <span className="text-[10px] font-semibold uppercase text-emerald-400">Your Role</span>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-300">{meta.description}</p>
            </div>
          );
        })}
      </div>

      {/* Admin-only Account Management */}
      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Create Account Form */}
          <form
            onSubmit={handleCreateAccount}
            className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-2"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">Create Friend Account</h3>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. arjun"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Arjun Nair"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="min 4 chars"
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="user">User</option>
                  <option value="officer">Officer</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-purple-300/90">
              Admin is locked exclusively to <strong>@{authMeta?.soleAdminUsername || 'kavin'}</strong>.
            </p>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Link to Squad Member <span className="text-slate-500">(for User self-logging)</span>
              </label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">None</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create Account
            </button>
          </form>

          {/* Accounts Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-purple-400" />
                <h3 className="text-base font-semibold text-white">Accounts ({accounts.length})</h3>
              </div>
              {loadingAccounts && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
            </div>

            <div className="space-y-2.5">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentUser?.id;
                return (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{acc.displayName}</span>
                        <span className="font-mono text-[11px] text-slate-400">@{acc.username}</span>
                        {isSelf && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Linked:{' '}
                        <span className="text-slate-300">
                          {members.find((m) => m.id === acc.memberId)?.name || 'None'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {acc.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-purple-500/45 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-300">
                          <ShieldCheck className="h-3 w-3" />
                          Sole Admin
                        </span>
                      ) : (
                        <select
                          value={acc.role}
                          onChange={(e) => handleUpdateAccount(acc.id, { role: e.target.value })}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-semibold text-white focus:border-purple-500 focus:outline-none"
                        >
                          <option value="user">User</option>
                          <option value="officer">Officer</option>
                        </select>
                      )}

                      <select
                        value={acc.memberId || ''}
                        onChange={(e) => handleUpdateAccount(acc.id, { memberId: e.target.value || null })}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
                        title="Link to member card"
                      >
                        <option value="">No member link</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => handleResetPassword(acc)}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition"
                        title="Reset password"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>

                      {!isSelf && (
                        <button
                          onClick={() => handleDeleteAccount(acc)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                          title="Delete account"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
          {authMeta?.needsAdminSetup
            ? 'Set up the first Admin account above to create Officer & User accounts for your squad.'
            : 'Account & role assignment is restricted to Admins.'}
        </div>
      )}

      {/* Permissions Matrix */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 overflow-x-auto">
        <h3 className="mb-3 text-base font-semibold text-white">Role Permissions</h3>
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-4 font-semibold">Action</th>
              <th className="py-2 px-3 text-center font-semibold text-slate-300">User</th>
              <th className="py-2 px-3 text-center font-semibold text-sky-300">Officer</th>
              <th className="py-2 px-3 text-center font-semibold text-purple-300">Admin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {permissionMatrix.map((row) => (
              <tr key={row.capability}>
                <td className="py-2.5 pr-4 text-slate-200">{row.capability}</td>
                {['user', 'officer', 'admin'].map((r) => (
                  <td key={r} className="py-2.5 px-3 text-center">
                    {row[r] ? (
                      <Check className="mx-auto h-4 w-4 text-emerald-400" />
                    ) : (
                      <Minus className="mx-auto h-4 w-4 text-slate-700" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
