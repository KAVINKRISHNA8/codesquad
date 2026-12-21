import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, LogIn, Loader2, KeyRound } from 'lucide-react';

export default function AuthModal({ open, onClose, needsAdminSetup, members = [], onLogin, onSetupAdmin }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [memberId, setMemberId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setUsername('');
      setDisplayName('');
      setPassword('');
      setMemberId('');
      setError('');
    }
  }, [open, needsAdminSetup]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (needsAdminSetup) {
        await onSetupAdmin({
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          memberId: memberId || null,
        });
      } else {
        await onLogin({ username: username.trim(), password });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            {needsAdminSetup ? (
              <ShieldCheck className="h-5 w-5 text-purple-400" />
            ) : (
              <KeyRound className="h-5 w-5 text-emerald-400" />
            )}
            <div>
              <h2 className="text-base font-semibold text-white">
                {needsAdminSetup ? 'Create Admin Account' : 'Sign In to CodeSquad'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {needsAdminSetup
                  ? 'First-time setup — you’ll manage roles & alerts'
                  : 'Use your Admin, Officer, or User credentials'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={needsAdminSetup ? 'e.g. kavin' : 'your username'}
              autoFocus
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {needsAdminSetup && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kavin Krishna"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsAdminSetup ? 'At least 4 characters' : 'Enter password'}
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {needsAdminSetup && members.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Link to member card <span className="text-slate-500">(optional)</span>
              </label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
              >
                <option value="">None (link later)</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-60 transition ${
              needsAdminSetup ? 'bg-purple-400 hover:bg-purple-300' : 'bg-emerald-500 hover:bg-emerald-400'
            }`}
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : needsAdminSetup ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <LogIn className="h-3.5 w-3.5" />
            )}
            {needsAdminSetup ? 'Claim Admin & Sign In' : 'Sign In'}
          </button>

          {!needsAdminSetup && (
            <p className="text-center text-[11px] text-slate-500">
              Need an account? Ask your squad <span className="text-purple-300 font-medium">Admin</span> to add you under the Roles tab.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
