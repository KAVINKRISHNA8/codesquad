import React, { useMemo, useState, useEffect } from 'react';
import {
  Lock,
  Plus,
  Pencil,
  Trash2,
  Clock,
  Search,
  ArrowUpDown,
  BellRing,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  CircleDashed,
  ArrowLeft,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { TaskModal } from './TodayTaskCard.jsx';

export default function OfficerTaskSpace({
  state,
  initialBatchId = null,
  onBack = null,
  onStateChanged,
  onTriggerAlert,
  showToast,
}) {
  const { todayTasks = [], batches = [], members = [] } = state;
  const [selectedScopeId, setSelectedScopeId] = useState(initialBatchId || 'general');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'none' | 'partial' | 'done'
  const [sortBy, setSortBy] = useState('solved_asc'); // 'solved_asc' | 'solved_desc' | 'name_asc' | 'name_desc'
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const scopeTabs = useMemo(
    () => [
      { id: 'general', label: 'General (All)', batch: null },
      ...batches.map((b) => ({ id: b.id, label: b.name, batch: b })),
    ],
    [batches]
  );

  useEffect(() => {
    if (initialBatchId) {
      setSelectedScopeId(initialBatchId);
    }
  }, [initialBatchId]);

  useEffect(() => {
    if (!scopeTabs.some((t) => t.id === selectedScopeId)) {
      setSelectedScopeId(scopeTabs[0]?.id || 'general');
    }
  }, [scopeTabs, selectedScopeId]);

  const activeScope = scopeTabs.find((t) => t.id === selectedScopeId) || scopeTabs[0];
  const activeBatchId = activeScope?.batch?.id || null;
  const activeTask = todayTasks.find((t) => (t.batchId || null) === activeBatchId) || null;

  const scopeMembers = useMemo(() => {
    if (!activeScope?.batch) return members;
    const ids = new Set(activeScope.batch.memberIds || []);
    return members.filter((m) => ids.has(m.id));
  }, [activeScope, members]);

  const memberRows = useMemo(() => {
    if (activeTask && Array.isArray(activeTask.memberStatuses)) {
      const memberLookup = new Map(members.map((m) => [m.id, m]));
      return activeTask.memberStatuses.map((ms) => {
        const full = memberLookup.get(ms.id);
        return {
          ...ms,
          leetcodeUsername: ms.leetcodeUsername || full?.leetcodeUsername || '',
          problemFlags: (activeTask.problems || []).map((p) => ({
            id: p.id,
            title: p.title,
            done: Array.isArray(p.completedBy) && p.completedBy.includes(ms.id),
          })),
        };
      });
    }
    return scopeMembers.map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      leetcodeUsername: m.leetcodeUsername || '',
      solvedCount: 0,
      totalCount: 0,
      status: 'none',
      problemFlags: [],
    }));
  }, [activeTask, members, scopeMembers]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = memberRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.name} ${row.leetcodeUsername}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'solved_asc') {
        if (a.solvedCount !== b.solvedCount) return a.solvedCount - b.solvedCount;
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'solved_desc') {
        if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'name_desc') return b.name.localeCompare(a.name);
      return a.name.localeCompare(b.name);
    });
  }, [memberRows, statusFilter, searchQuery, sortBy]);

  const counts = useMemo(
    () => ({
      all: memberRows.length,
      none: memberRows.filter((r) => r.status === 'none').length,
      partial: memberRows.filter((r) => r.status === 'partial').length,
      done: memberRows.filter((r) => r.status === 'done').length,
    }),
    [memberRows]
  );

  async function handleSaveTask(payload) {
    const res = await api.saveDailyTask(payload);
    onStateChanged(res.state);
    const scopeLabel = activeScope?.batch ? activeScope.batch.name : 'General';
    showToast(`Saved daily task for ${scopeLabel}!`, 'success');
  }

  async function handleDeleteTask() {
    if (!activeTask || !window.confirm(`Remove today's task for ${activeScope?.label}?`)) return;
    try {
      const res = await api.deleteDailyTask(activeTask.id);
      onStateChanged(res.state);
      showToast('Cleared daily task', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleNudgeMember(row) {
    if (!onTriggerAlert) return;
    const taskLabel = activeTask ? `"${activeTask.title}"` : "today's daily task";
    await onTriggerAlert({
      memberId: row.id,
      message: `Reminder: Please complete ${taskLabel}${activeTask?.dueTime ? ` (Due ${activeTask.dueTime})` : ''}.`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Private Header */}
      <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950 p-5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Batches
          </button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              <Lock className="h-3 w-3" />
              Officer Private Workspace
            </span>
            <h1 className="mt-1.5 text-lg font-bold text-white sm:text-xl">
              Daily Task Control Center
            </h1>
            <p className="text-xs text-slate-400">
              Assign daily problems with due times, and sort or filter students who have not solved yet.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 transition"
            >
              {activeTask ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {activeTask ? 'Edit / Assign Questions' : 'Assign Daily Task'}
            </button>
            {activeTask && (
              <button
                type="button"
                onClick={handleDeleteTask}
                className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                title="Clear daily task"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scope Selector Tabs */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3.5">
          {scopeTabs.map((tab) => {
            const t = todayTasks.find((item) => (item.batchId || null) === (tab.batch?.id || null));
            const active = tab.id === activeScope?.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedScopeId(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-500 text-white shadow'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                {t && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active ? 'bg-indigo-700/80 text-indigo-100' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {t.problems.length}Q
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Current Task Summary */}
      {activeTask ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white">{activeTask.title}</h2>
              {activeTask.durationDays > 1 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  {activeTask.durationLabel} · Ends {activeTask.endDateKey}
                </span>
              )}
              {activeTask.dueTime && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                  <Clock className="h-3 w-3" />
                  Due {activeTask.dueTime}
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400">
              <strong className="font-mono text-emerald-300">
                {counts.done}/{counts.all}
              </strong>{' '}
              completed all problems
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {activeTask.problems.map((p, idx) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] font-bold text-slate-500">#{idx + 1}</span>
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 truncate font-semibold text-white hover:text-indigo-300 hover:underline"
                  >
                    {p.title}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  {p.completedCount}/{counts.all} solved
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
          No daily task assigned yet for <strong className="text-white">{activeScope?.label}</strong>. Click{' '}
          <strong className="text-indigo-300">Assign Daily Task</strong> above to post problems and set a due time.
        </div>
      )}

      {/* Sort, Filter & Search Controls + Student Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'all', label: `All (${counts.all})` },
              { key: 'none', label: `Not Solved (${counts.none})` },
              { key: 'partial', label: `Partial (${counts.partial})` },
              { key: 'done', label: `Solved All (${counts.done})` },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setStatusFilter(opt.key)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  statusFilter === opt.key
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student or LeetCode..."
                className="w-48 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent text-xs text-slate-200 focus:outline-none"
              >
                <option value="solved_asc" className="bg-slate-900">Solved: Low → High</option>
                <option value="solved_desc" className="bg-slate-900">Solved: High → Low</option>
                <option value="name_asc" className="bg-slate-900">Name: A → Z</option>
                <option value="name_desc" className="bg-slate-900">Name: Z → A</option>
              </select>
            </div>
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No students match the selected filter.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredRows.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color || '#10b981' }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{row.name}</span>
                      {row.leetcodeUsername && (
                        <span className="font-mono text-[10px] text-amber-300/90">
                          @{row.leetcodeUsername}
                        </span>
                      )}
                    </div>
                    {row.problemFlags.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {row.problemFlags.map((pf, idx) => (
                          <span
                            key={pf.id}
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              pf.done
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/10 text-rose-300/80'
                            }`}
                            title={pf.title}
                          >
                            #{idx + 1} {pf.done ? '✓' : '✗'}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {activeTask && (
                    <span className="font-mono text-xs font-bold text-slate-200">
                      {row.solvedCount}/{row.totalCount}
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      row.status === 'done'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : row.status === 'partial'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {row.status === 'done' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : row.status === 'partial' ? (
                      <AlertCircle className="h-3 w-3" />
                    ) : (
                      <CircleDashed className="h-3 w-3" />
                    )}
                    {row.status === 'done' ? 'Solved All' : row.status === 'partial' ? 'Partial' : 'Not Solved'}
                  </span>

                  {row.status !== 'done' && (
                    <button
                      type="button"
                      onClick={() => handleNudgeMember(row)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 transition"
                      title="Send reminder alert"
                    >
                      <BellRing className="h-3 w-3" />
                      Nudge
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <TaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTask={activeTask}
        targetBatch={activeScope?.batch}
        onSave={handleSaveTask}
      />
    </div>
  );
}
