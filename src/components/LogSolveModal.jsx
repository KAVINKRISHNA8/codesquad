import React, { useState, useEffect } from 'react';
import { X, Plus, Loader2 } from 'lucide-react';

export default function LogSolveModal({ open, onClose, member, onLog }) {
  const [platform, setPlatform] = useState('leetcode');
  const [difficulty, setDifficulty] = useState('Medium');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPlatform('leetcode');
      setDifficulty('Medium');
      setTitle('');
    }
  }, [open]);

  if (!open || !member) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await onLog({ memberId: member.id, platform, difficulty, title: title.trim() });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Log a Solve</h2>
            <p className="text-xs text-slate-400">Adding to {member.name}'s progress today</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Platform</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'leetcode', label: 'LeetCode', active: 'border-amber-500/70 bg-amber-500/15 text-amber-300' },
                { id: 'gfg', label: 'GFG', active: 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300' },
                { id: 'other', label: 'Other', active: 'border-indigo-500/70 bg-indigo-500/15 text-indigo-300' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatform(p.id)}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                    platform === p.id ? p.active : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Difficulty</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'Easy', active: 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300' },
                { id: 'Medium', active: 'border-amber-500/70 bg-amber-500/15 text-amber-300' },
                { id: 'Hard', active: 'border-rose-500/70 bg-rose-500/15 text-rose-300' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDifficulty(d.id)}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                    difficulty === d.id ? d.active : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d.id}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Problem Name (optional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Two Sum / Detect Loop in Linked List"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Log Solve
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
