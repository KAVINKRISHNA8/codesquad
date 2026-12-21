import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Square,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  Loader2,
  Sparkles,
  Plus,
} from 'lucide-react';
import { hasRole } from '../lib/roles.js';
import { api } from '../lib/api.js';

function TaskModal({ open, onClose, initialTask, onSave }) {
  const [title, setTitle] = useState("Today's 2-Problem Challenge");
  const [p1Url, setP1Url] = useState('');
  const [p1Title, setP1Title] = useState('');
  const [p1Diff, setP1Diff] = useState('Medium');
  const [p2Url, setP2Url] = useState('');
  const [p2Title, setP2Title] = useState('');
  const [p2Diff, setP2Diff] = useState('Medium');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle(initialTask?.title || "Today's 2-Problem Challenge");
      const p1 = initialTask?.problems?.[0];
      const p2 = initialTask?.problems?.[1];
      setP1Url(p1?.url || '');
      setP1Title(p1?.title || '');
      setP1Diff(p1?.difficulty || 'Easy');
      setP2Url(p2?.url || '');
      setP2Title(p2?.title || '');
      setP2Diff(p2?.difficulty || 'Medium');
      setError('');
    }
  }, [open, initialTask]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const problems = [];
    if (p1Url.trim()) problems.push({ id: 'p1', url: p1Url.trim(), title: p1Title.trim(), difficulty: p1Diff });
    if (p2Url.trim()) problems.push({ id: 'p2', url: p2Url.trim(), title: p2Title.trim(), difficulty: p2Diff });
    if (problems.length === 0) {
      return setError('Paste at least 1 problem link (recommended: 2 links).');
    }

    setSaving(true);
    try {
      await onSave({ title: title.trim() || "Today's 2-Problem Challenge", problems });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save task.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Assign Today's 2 Problem Links</h2>
              <p className="text-[11px] text-slate-400">
                Paste LeetCode or GeeksforGeeks URLs — titles &amp; platforms auto-detect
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
            <label className="mb-1 block text-xs font-medium text-slate-300">Task Heading</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Arrays & Sliding Window"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Problem 1 */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
            <span className="text-xs font-semibold text-amber-400">Problem 1</span>
            <input
              type="url"
              value={p1Url}
              onChange={(e) => setP1Url(e.target.value)}
              placeholder="https://leetcode.com/problems/two-sum/"
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white focus:border-amber-500 focus:outline-none"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={p1Title}
                onChange={(e) => setP1Title(e.target.value)}
                placeholder="Title (auto-filled from link)"
                className="col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={p1Diff}
                onChange={(e) => setP1Diff(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
          </div>

          {/* Problem 2 */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
            <span className="text-xs font-semibold text-emerald-400">Problem 2</span>
            <input
              type="url"
              value={p2Url}
              onChange={(e) => setP2Url(e.target.value)}
              placeholder="https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={p2Title}
                onChange={(e) => setP2Title(e.target.value)}
                placeholder="Title (auto-filled from link)"
                className="col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={p2Diff}
                onChange={(e) => setP2Diff(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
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
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Assign Today's Task
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const DIFF_BADGE = {
  Easy: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Hard: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export default function TodayTaskCard({ state, currentUser, onStateChanged, showToast }) {
  const { todayTask, members = [] } = state;
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const [modalOpen, setModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const myMember = currentUser?.memberId
    ? members.find((m) => m.id === currentUser.memberId)
    : null;

  async function handleSaveTask(payload) {
    const res = await api.saveDailyTask(payload);
    onStateChanged(res.state);
    showToast("Today's assigned task published to the squad!", 'success');
  }

  async function handleDeleteTask() {
    if (!todayTask || !window.confirm("Remove today's assigned problem links?")) return;
    try {
      const res = await api.deleteDailyTask(todayTask.id);
      onStateChanged(res.state);
      showToast("Cleared today's task", 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleToggle(problemId) {
    if (!currentUser) {
      showToast('Sign in to mark your task complete!', 'warning');
      return;
    }
    if (!myMember) {
      showToast('Link your account to a squad member card (Roles tab) to check off tasks.', 'warning');
      return;
    }
    setTogglingId(problemId);
    try {
      const res = await api.toggleDailyTask(todayTask.id, { problemId, memberId: myMember.id });
      onStateChanged(res.state);
      showToast(res.completed ? 'Marked complete! Progress updated.' : 'Marked incomplete.', res.completed ? 'success' : 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/35 via-slate-900 to-slate-950 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              <Sparkles className="h-3 w-3" />
              Today's Assigned Task
            </span>
            {todayTask && (
              <span className="text-[11px] text-slate-400">
                Assigned by <span className="font-mono text-sky-300">@{todayTask.assignedByUsername}</span> ·{' '}
                <span className="font-mono text-emerald-300">
                  {todayTask.allCompletedCount}/{members.length}
                </span>{' '}
                finished all
              </span>
            )}
          </div>
          <h2 className="mt-1 text-base font-bold text-white">
            {todayTask ? todayTask.title : 'No daily problems assigned yet'}
          </h2>
        </div>

        {isOfficer && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 transition"
            >
              {todayTask ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {todayTask ? 'Edit 2 Links' : 'Assign 2 Links'}
            </button>
            {todayTask && (
              <button
                onClick={handleDeleteTask}
                className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                title="Clear today's task"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {!todayTask ? (
        <p className="mt-2 text-xs text-slate-400">
          {isOfficer
            ? 'Click "Assign 2 Links" to post today’s LeetCode / GeeksforGeeks problems — everyone’s progress bar updates automatically as they solve them.'
            : 'An Officer or Admin can post today’s 2 problem links here. Once completed, your progress updates automatically!'}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Personal progress indicator when signed in & linked */}
          {myMember && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Your Task Progress ({myMember.name})
                </span>
                <span className="font-mono font-bold text-white">
                  {myMember.computed.tasksCompletedCount}/{myMember.computed.tasksTotalCount} (
                  {myMember.computed.taskProgressPct}%)
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    myMember.computed.taskProgressPct === 100 ? 'bg-emerald-400' : 'bg-indigo-400'
                  }`}
                  style={{ width: `${myMember.computed.taskProgressPct}%` }}
                />
              </div>
              {!myMember.leetcodeUsername && (
                <p className="mt-1.5 text-[11px] text-amber-300/90">
                  No LeetCode ID linked on your card yet — click <strong>+ Add ID</strong> below so solved problems auto-sync!
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {todayTask.problems.map((p, idx) => {
              const isDoneByMe = Boolean(myMember && myMember.computed.completedTaskIds.includes(p.id));
              const isAuto = Boolean(myMember && myMember.computed.autoMatchedTaskIds.includes(p.id));
              const isToggling = togglingId === p.id;

              return (
                <div
                  key={p.id}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                    isDoneByMe
                      ? 'border-emerald-500/45 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      onClick={() => handleToggle(p.id)}
                      disabled={isToggling}
                      className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-400 disabled:opacity-50 transition"
                      title={isDoneByMe ? 'Completed — click to toggle' : 'Mark as completed'}
                    >
                      {isToggling ? (
                        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                      ) : isDoneByMe ? (
                        <CheckSquare className="h-5 w-5 text-emerald-400" />
                      ) : (
                        <Square className="h-5 w-5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-500">#{idx + 1}</span>
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className={`inline-flex items-center gap-1 truncate text-sm font-semibold hover:underline ${
                            isDoneByMe ? 'text-emerald-200' : 'text-white'
                          }`}
                        >
                          {p.title}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                            p.platform === 'leetcode'
                              ? 'bg-amber-500/15 text-amber-300'
                              : p.platform === 'gfg'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-indigo-500/15 text-indigo-300'
                          }`}
                        >
                          {p.platform === 'gfg' ? 'GFG' : p.platform}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${DIFF_BADGE[p.difficulty] || DIFF_BADGE.Medium}`}>
                          {p.difficulty}
                        </span>
                        {isAuto && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-semibold text-emerald-300">
                            Fetched from LeetCode ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-400">
                    {p.completedCount}/{members.length} done
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <TaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTask={todayTask}
        onSave={handleSaveTask}
      />
    </div>
  );
}
