import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, LogIn, UserPlus, Loader2, KeyRound } from 'lucide-react';

export default function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  needsAdminSetup,
  members = [],
  onLogin,
  onRegister,
  onSetupAdmin,
}) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [leetcodeUsername, setLeetcodeUsername] = useState('');
  const [gfgUsername, setGfgUsername] = useState('');
  const [memberId, setMemberId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setMode(initialMode === 'register' ? 'register' : 'login');
      setUsername('');
      setDisplayName('');
      setPassword('');
      setLeetcodeUsername('');
      setGfgUsername('');
      setMemberId('');
      setError('');
    }
  }, [open, initialMode, needsAdminSetup]);

  if (!open) return null;

  const isSetup = Boolean(needsAdminSetup);
  const isRegister = !isSetup && mode === 'register';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isSetup) {
        await onSetupAdmin({
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          memberId: memberId || null,
        });
      } else if (isRegister) {
        await onRegister({
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          leetcodeUsername: leetcodeUsername.trim(),
          gfgUsername: gfgUsername.trim(),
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
            {isSetup ? (
              <ShieldCheck className="h-5 w-5 text-purple-400" />
            ) : isRegister ? (
              <UserPlus className="h-5 w-5 text-emerald-400" />
            ) : (
              <KeyRound className="h-5 w-5 text-emerald-400" />
            )}
            <div>
              <h2 className="text-base font-semibold text-white">
                {isSetup ? 'Create Admin Account' : isRegister ? 'Join Squad as User' : 'Sign In to CodeSquad'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isSetup
                  ? 'First-time setup — sole Admin account'
                  : isRegister
                  ? 'Anyone can join as a User & track daily progress'
                  : 'Use your Admin, Officer, or User account'}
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
          {!isSetup && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`rounded-lg py-1.5 font-semibold transition ${
                  mode === 'login' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`rounded-lg py-1.5 font-semibold transition ${
                  mode === 'register' ? 'bg-emerald-500/20 text-emerald-300 shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Join as User
              </button>
            </div>
          )}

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
              placeholder={isSetup ? 'e.g. kavin' : isRegister ? 'e.g. rahul' : 'your username'}
              autoFocus
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {(isSetup || isRegister) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Rahul Kumar"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup || isRegister ? 'At least 4 characters' : 'Enter password'}
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {isRegister && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-amber-400">
                  LeetCode ID <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={leetcodeUsername}
                  onChange={(e) => setLeetcodeUsername(e.target.value)}
                  placeholder="username or profile URL"
                  required
                  className="w-full rounded-lg border border-amber-500/45 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-emerald-400">
                  GFG Handle <span className="text-slate-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={gfgUsername}
                  onChange={(e) => setGfgUsername(e.target.value)}
                  placeholder="handle"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <p className="col-span-full text-[10px] text-slate-500">
                Your LeetCode account is verified live on signup to auto-track daily tasks &amp; progress.
              </p>
            </div>
          )}

          {isSetup && members.length > 0 && (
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
              isSetup ? 'bg-purple-400 hover:bg-purple-300' : 'bg-emerald-500 hover:bg-emerald-400'
            }`}
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isSetup ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : isRegister ? (
              <UserPlus className="h-3.5 w-3.5" />
            ) : (
              <LogIn className="h-3.5 w-3.5" />
            )}
            {isSetup ? 'Claim Admin & Sign In' : isRegister ? 'Create User Account & Join' : 'Sign In'}
          </button>

          {isRegister && (
            <p className="text-center text-[11px] text-slate-500">
              Joining gives you the <strong className="text-slate-300">User</strong> role. Officer appointments require an Admin credential &amp; email verification.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
