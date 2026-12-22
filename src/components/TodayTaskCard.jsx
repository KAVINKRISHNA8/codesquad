import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  Loader2,
  Sparkles,
  Plus,
  Clock,
  Users,
} from 'lucide-react';
import { hasRole } from '../lib/roles.js';
import { api } from '../lib/api.js';
import { TOPIC_ROADMAPS, COMPANY_ROADMAPS } from '../data/roadmaps.js';

function createEmptyRow(index, defaultDifficulty = 'Medium') {
  return {
    id: `p${index + 1}-${Date.now().toString(36).slice(-4)}`,
    url: '',
    title: '',
    difficulty: defaultDifficulty,
  };
}

const DURATION_OPTIONS = [
  { days: 1, label: '1 Day' },
  { days: 3, label: '3 Days' },
  { days: 7, label: '1 Week' },
  { days: 30, label: '1 Month' },
  { days: 365, label: '1 Year' },
];

export function TaskModal({ open, onClose, initialTask, targetBatch, hasCompanyAccess = false, onSave }) {
  const [title, setTitle] = useState("Today's Challenge");
  const [dueTime, setDueTime] = useState('');
  const [durationDays, setDurationDays] = useState(1);
  const [importPresetId, setImportPresetId] = useState('');
  const [importStage, setImportStage] = useState('Foundations');
  const [rows, setRows] = useState([createEmptyRow(0, 'Easy'), createEmptyRow(1, 'Medium')]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle(initialTask?.title || "Today's Challenge");
      setDueTime(initialTask?.dueTime || '');
      setDurationDays(Number(initialTask?.durationDays) || 1);
      if (initialTask?.problems?.length > 0) {
        setRows(
          initialTask.problems.map((p, idx) => ({
            id: p.id || `p${idx + 1}`,
            url: p.url || '',
            title: p.title || '',
            difficulty: p.difficulty || 'Medium',
          }))
        );
      } else {
        setRows([createEmptyRow(0, 'Easy'), createEmptyRow(1, 'Medium')]);
      }
      setError('');
    }
  }, [open, initialTask]);

  if (!open) return null;

  function updateRow(idx, patch) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function addRow() {
    if (rows.length >= 30) return;
    setRows((prev) => [...prev, createEmptyRow(prev.length, 'Medium')]);
  }

  function handleImportRoadmap() {
    if (!importPresetId) return;
    const allSets = [...TOPIC_ROADMAPS, ...(hasCompanyAccess ? COMPANY_ROADMAPS : [])];
    const preset = allSets.find((s) => s.id === importPresetId);
    if (!preset) return;
    const list =
      importStage === 'all'
        ? preset.problems
        : preset.problems.filter((p) => p.stage === importStage);
    if (list.length === 0) return;
    setTitle(`${preset.title}${importStage === 'all' ? '' : ` — ${importStage}`}`.slice(0, 64));
    setRows(
      list.slice(0, 30).map((p, idx) => ({
        id: p.id || `p${idx + 1}`,
        url: p.url,
        title: p.title,
        difficulty: p.difficulty || 'Medium',
      }))
    );
  }

  function removeRow(idx) {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const problems = rows
      .filter((r) => r.url.trim())
      .map((r, idx) => ({
        id: r.id || `p${idx + 1}`,
        url: r.url.trim(),
        title: r.title.trim(),
        difficulty: r.difficulty,
      }));

    if (problems.length === 0) {
      return setError('Paste at least 1 problem link.');
    }

    setSaving(true);
    try {
      await onSave({
        title: title.trim() || "Today's Challenge",
        problems,
        batchId: targetBatch?.id || null,
        dueTime: dueTime || null,
        durationDays,
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save task.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Assign Daily Problem Links{targetBatch ? ` — ${targetBatch.name}` : ' — General'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Add 2 or more LeetCode / GeeksforGeeks links — titles auto-detect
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

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2">
            <label className="block text-[11px] font-semibold text-indigo-300">
              Quick-Fill from Topic{hasCompanyAccess ? ' or Company' : ''} Roadmap
            </label>
            <div className="flex flex-wrap gap-2">
              <select
                value={importPresetId}
                onChange={(e) => setImportPresetId(e.target.value)}
                className="flex-1 min-w-[160px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                <option value="">Select Topic / Company...</option>
                <optgroup label="DSA Topics">
                  {TOPIC_ROADMAPS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} (25)
                    </option>
                  ))}
                </optgroup>
                {hasCompanyAccess && (
                  <optgroup label="Unlocked Companies">
                    {COMPANY_ROADMAPS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} (25)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <select
                value={importStage}
                onChange={(e) => setImportStage(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                <option value="Foundations">Foundations (8)</option>
                <option value="Core Patterns">Core Patterns (10)</option>
                <option value="Mastery">Mastery (7)</option>
                <option value="all">All 25 Sums</option>
              </select>
              <button
                type="button"
                onClick={handleImportRoadmap}
                disabled={!importPresetId}
                className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40 transition"
              >
                Load
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">Task Heading</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Arrays & Sliding Window"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Due Time (Optional)</label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Task Duration</label>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setDurationDays(opt.days)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    durationDays === opt.days
                      ? 'bg-indigo-500 text-white font-semibold'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {rows.map((row, idx) => (
              <div key={row.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-400">Problem {idx + 1}</span>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300 transition"
                      title="Remove question"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={row.url}
                  onChange={(e) => updateRow(idx, { url: e.target.value })}
                  placeholder={
                    idx === 0
                      ? 'https://leetcode.com/problems/two-sum/'
                      : 'https://leetcode.com/problems/... or https://www.geeksforgeeks.org/problems/...'
                  }
                  required={idx === 0}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white focus:border-amber-500 focus:outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={row.title}
                    onChange={(e) => updateRow(idx, { title: e.target.value })}
                    placeholder="Title (auto-filled from link)"
                    className="col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <select
                    value={row.difficulty}
                    onChange={(e) => updateRow(idx, { difficulty: e.target.value })}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>
            ))}
          </div>

          {rows.length < 30 && (
            <button
              type="button"
              onClick={addRow}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/40 px-3 py-2 text-xs font-semibold text-indigo-300 hover:border-indigo-500/60 hover:bg-indigo-500/10 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Another Question ({rows.length}/30)
            </button>
          )}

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
              Save Task ({rows.filter((r) => r.url.trim()).length})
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
  const { todayTasks = [], todayTask: legacyTodayTask, batches = [], members = [] } = state;
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const [modalOpen, setModalOpen] = useState(false);
  const [memberFilter, setMemberFilter] = useState('none'); // 'all' | 'none' | 'partial' | 'done'

  const normalizedTasks = todayTasks.length > 0 ? todayTasks : legacyTodayTask ? [legacyTodayTask] : [];

  const scopeTabs = isOfficer
    ? [
        { id: 'general', label: 'General (All)', batch: null },
        ...batches.map((b) => ({ id: b.id, label: b.name, batch: b })),
      ]
    : normalizedTasks.map((t) => ({
        id: t.batchId || 'general',
        label: t.batchName || 'General',
        batch: t.batchId ? { id: t.batchId, name: t.batchName } : null,
      }));

  const [selectedScopeId, setSelectedScopeId] = useState('general');

  useEffect(() => {
    if (scopeTabs.length === 0) return;
    if (!scopeTabs.some((tab) => tab.id === selectedScopeId)) {
      setSelectedScopeId(scopeTabs[0].id);
    }
  }, [scopeTabs.map((t) => t.id).join(','), selectedScopeId]);

  const activeScope = scopeTabs.find((t) => t.id === selectedScopeId) || scopeTabs[0] || {
    id: 'general',
    label: 'General (All)',
    batch: null,
  };
  const activeBatchId = activeScope.batch?.id || null;
  const todayTask =
    normalizedTasks.find((t) => (t.batchId || null) === activeBatchId) ||
    (!isOfficer ? normalizedTasks[0] || null : null);

  const scopeMemberCount = todayTask?.scopeMemberCount ?? (activeScope.batch ? activeScope.batch.memberIds?.length || 0 : members.length);

  const myMember = currentUser?.memberId
    ? members.find((m) => m.id === currentUser.memberId)
    : null;

  async function handleSaveTask(payload) {
    const res = await api.saveDailyTask(payload);
    onStateChanged(res.state);
    const scopeLabel = activeScope.batch ? activeScope.batch.name : 'General';
    showToast(`Published ${payload.problems.length} problem(s) to ${scopeLabel} task!`, 'success');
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

  return (
    <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/35 via-slate-900 to-slate-950 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              <Sparkles className="h-3 w-3" />
              Today's Assigned Task
            </span>
            {(todayTask?.batchName || activeScope.batch) && (
              <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                Batch: {todayTask?.batchName || activeScope.batch?.name}
              </span>
            )}
            {todayTask?.durationDays > 1 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                {todayTask.durationLabel} · Ends {todayTask.endDateKey}
              </span>
            )}
            {todayTask?.dueTime && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                <Clock className="h-3 w-3" />
                Due {todayTask.dueTime}
              </span>
            )}
            {todayTask && (
              <span className="text-[11px] text-slate-400">
                Assigned by <span className="font-mono text-sky-300">@{todayTask.assignedByUsername}</span> ·{' '}
                <span className="font-mono text-slate-200">{todayTask.problems.length}</span>{' '}
                {todayTask.problems.length === 1 ? 'problem' : 'problems'} ·{' '}
                <span className="font-mono text-emerald-300">
                  {todayTask.allCompletedCount}/{scopeMemberCount}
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
              {todayTask ? 'Add / Edit Questions' : 'Assign Questions'}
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

      {(isOfficer ? batches.length > 0 : scopeTabs.length > 1) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 pb-3">
          {scopeTabs.map((tab) => {
            const tabTask = normalizedTasks.find((t) => (t.batchId || null) === (tab.batch?.id || null));
            const active = tab.id === activeScope.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedScopeId(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {tabTask && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      active ? 'bg-indigo-700/70 text-indigo-100' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tabTask.problems.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {!todayTask ? (
        <p className="mt-2 text-xs text-slate-400">
          {isOfficer
            ? 'Click "Assign Questions" to post today’s LeetCode / GeeksforGeeks problems — you can add 2 or more anytime.'
            : 'An Officer or Admin can post today’s problem links here. Progress updates automatically from your linked LeetCode account!'}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {myMember && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Your Task Progress ({myMember.name})
                </span>
                <div className="flex items-center gap-2">
                  {myMember.computed.taskProgressPct === 100 && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      Completed ✓
                    </span>
                  )}
                  <span className="font-mono font-bold text-white">
                    {myMember.computed.tasksCompletedCount}/{myMember.computed.tasksTotalCount} (
                    {myMember.computed.taskProgressPct}%)
                  </span>
                </div>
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
                  No LeetCode ID linked on your card yet — link your LeetCode account so solved problems auto-sync!
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {todayTask.problems.map((p, idx) => {
              const compositeKey = `${todayTask.id}:${p.id}`;
              const isDoneByMe = Boolean(
                myMember &&
                  (myMember.computed.completedTaskIds.includes(compositeKey) ||
                    myMember.computed.completedTaskIds.includes(p.id))
              );
              const isAuto = Boolean(
                myMember &&
                  (myMember.computed.autoMatchedTaskIds.includes(compositeKey) ||
                    myMember.computed.autoMatchedTaskIds.includes(p.id))
              );

              return (
                <div
                  key={p.id}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                    isDoneByMe
                      ? 'border-emerald-500/45 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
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
                      {isDoneByMe && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-semibold text-emerald-300">
                          {isAuto ? 'Completed · LeetCode ✓' : 'Completed ✓'}
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-400">
                    {p.completedCount}/{scopeMemberCount} done
                  </span>
                </div>
              );
            })}
          </div>

          {Array.isArray(todayTask.memberStatuses) && todayTask.memberStatuses.length > 0 && (
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Users className="h-3.5 w-3.5 text-indigo-400" />
                  Task Completion Filter
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[
                    { key: 'all', label: `All (${todayTask.memberStatuses.length})` },
                    {
                      key: 'none',
                      label: `Not Solved (${todayTask.memberStatuses.filter((ms) => ms.status === 'none').length})`,
                    },
                    {
                      key: 'partial',
                      label: `Partial (${todayTask.memberStatuses.filter((ms) => ms.status === 'partial').length})`,
                    },
                    {
                      key: 'done',
                      label: `Solved All (${todayTask.memberStatuses.filter((ms) => ms.status === 'done').length})`,
                    },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setMemberFilter(opt.key)}
                      className={`rounded-lg px-2 py-1 font-medium transition ${
                        memberFilter === opt.key
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const list =
                  memberFilter === 'all'
                    ? todayTask.memberStatuses
                    : todayTask.memberStatuses.filter((ms) => ms.status === memberFilter);
                if (list.length === 0) {
                  return (
                    <p className="text-[11px] text-slate-500">
                      No members in this filter.
                    </p>
                  );
                }
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((ms) => (
                      <span
                        key={ms.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                          ms.status === 'done'
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                            : ms.status === 'partial'
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                            : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: ms.color || '#10b981' }}
                        />
                        <span className="font-medium">{ms.name}</span>
                        <span className="font-mono text-[10px] opacity-80">
                          {ms.solvedCount}/{ms.totalCount}
                        </span>
                      </span>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      <TaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTask={todayTask}
        targetBatch={activeScope.batch}
        hasCompanyAccess={Boolean(currentUser && (currentUser.role === 'admin' || currentUser.hasCompanyAccess))}
        onSave={handleSaveTask}
      />
    </div>
  );
}
