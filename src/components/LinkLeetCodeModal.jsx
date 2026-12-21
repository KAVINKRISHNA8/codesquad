import React, { useState, useEffect } from 'react';
import { X, Link2, CheckCircle2, Loader2 } from 'lucide-react';

export default function LinkLeetCodeModal({ open, currentUser, member, onClose, onLink }) {
  const [leetcodeUsername, setLeetcodeUsername] = useState('');
  const [gfgUsername, setGfgUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setLeetcodeUsername(member?.leetcodeUsername || '');
      setGfgUsername(member?.gfgUsername || '');
      setDisplayName(member?.name || currentUser?.displayName || currentUser?.username || '');
      setError('');
    }
  }, [open, member, currentUser]);

  if (!open || !currentUser) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!leetcodeUsername.trim()) {
      return setError('Please enter your LeetCode username or profile URL.');
    }
    setSubmitting(true);
    try {
      await onLink({
        leetcodeUsername: leetcodeUsername.trim(),
        gfgUsername: gfgUsername.trim(),
        displayName: displayName.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not verify LeetCode account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Link Your LeetCode Account</h2>
              <p className="text-[11px] text-slate-400">
                We verify your handle live and auto-sync your daily task progress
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-amber-400">
              LeetCode Username or Profile URL <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={leetcodeUsername}
              onChange={(e) => setLeetcodeUsername(e.target.value)}
              placeholder="e.g. kavin_codes or https://leetcode.com/u/kavin_codes/"
              required
              autoFocus
              className="w-full rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Must be a real public LeetCode username so your submissions can be fetched automatically.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-emerald-400">
              GeeksforGeeks Handle <span className="text-slate-500">(optional)</span>
            </label>
            <input
              type="text"
              value={gfgUsername}
              onChange={(e) => setGfgUsername(e.target.value)}
              placeholder="e.g. your_gfg_handle"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Display Name on Leaderboard</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Kavin Krishna"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60 transition"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {submitting ? 'Verifying & Syncing...' : 'Verify & Link LeetCode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
