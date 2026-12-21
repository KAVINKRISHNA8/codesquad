import React, { useState, useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';

const COLORS = [
  '#10b981', // emerald
  '#6366f1', // indigo
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#a855f7', // purple
  '#f97316', // orange
  '#3b82f6', // blue
];

export default function MemberModal({ open, onClose, onSave, initialMember = null, defaultGoal = 2, canEditRole = false }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('user');
  const [leetcodeUsername, setLeetcodeUsername] = useState('');
  const [gfgUsername, setGfgUsername] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [dailyGoalOverride, setDailyGoalOverride] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [customNote, setCustomNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      if (initialMember) {
        setName(initialMember.name || '');
        setRole(initialMember.role || 'user');
        setLeetcodeUsername(initialMember.leetcodeUsername || '');
        setGfgUsername(initialMember.gfgUsername || '');
        setColor(initialMember.color || COLORS[0]);
        setDailyGoalOverride(initialMember.dailyGoalOverride ?? '');
        setAlertsEnabled(initialMember.alertsEnabled !== false);
        setCustomNote(initialMember.customNote || '');
      } else {
        setName('');
        setRole('user');
        setLeetcodeUsername('');
        setGfgUsername('');
        setColor(COLORS[Math.floor(Math.random() * COLORS.length)]);
        setDailyGoalOverride('');
        setAlertsEnabled(true);
        setCustomNote('');
      }
      setError('');
    }
  }, [open, initialMember]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Please enter a name.');
    if (!leetcodeUsername.trim() && !gfgUsername.trim()) {
      return setError('Add at least a LeetCode or GeeksforGeeks username.');
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        ...(canEditRole ? { role } : {}),
        leetcodeUsername: leetcodeUsername.trim(),
        gfgUsername: gfgUsername.trim(),
        color,
        dailyGoalOverride: dailyGoalOverride === '' ? null : Number(dailyGoalOverride),
        alertsEnabled,
        customNote: customNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save member.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-white">
            {initialMember ? `Edit ${initialMember.name}` : 'Add Friend to Squad'}
          </h2>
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
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Display Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kavin"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              autoFocus
            />
          </div>

          {canEditRole && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-purple-300">Squad Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
              >
                <option value="user">User — View & log own solves</option>
                <option value="officer">Officer — Add/edit friends & send alerts</option>
                <option value="admin">Admin — Full squad & role control</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-amber-400">LeetCode Username</label>
              <input
                type="text"
                value={leetcodeUsername}
                onChange={(e) => setLeetcodeUsername(e.target.value)}
                placeholder="e.g. neetcoderyt"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-emerald-400">GeeksforGeeks Handle</label>
              <input
                type="text"
                value={gfgUsername}
                onChange={(e) => setGfgUsername(e.target.value)}
                placeholder="e.g. sandeep_jain"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Daily Goal Override <span className="text-slate-500">(default {defaultGoal})</span>
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={dailyGoalOverride}
                onChange={(e) => setDailyGoalOverride(e.target.value)}
                placeholder={`${defaultGoal} / day`}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Badge Color</label>
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110' : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Status Note (optional)</label>
            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g. Doing Striver SDE Sheet"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5">
            <div>
              <p className="text-xs font-medium text-slate-200">Include in daily alerts</p>
              <p className="text-[11px] text-slate-500">Warn if daily target isn't met before deadline</p>
            </div>
            <input
              type="checkbox"
              checked={alertsEnabled}
              onChange={(e) => setAlertsEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {initialMember ? 'Save Changes' : 'Add & Sync Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
