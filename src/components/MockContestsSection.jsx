import React, { useState, useEffect } from 'react';
import {
  Timer,
  Trophy,
  Plus,
  Trash2,
  ExternalLink,
  X,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { hasRole } from '../lib/roles.js';
import { TOPIC_ROADMAPS, COMPANY_ROADMAPS } from '../data/roadmaps.js';

function formatRemaining(sec) {
  if (sec <= 0) return 'Ended';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function MockContestsSection({ state, currentUser, onStateChanged, showToast }) {
  const { contests = [], batches = [] } = state;
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const hasCompanyAccess = Boolean(
    isOfficer && currentUser && (currentUser.role === 'admin' || currentUser.hasCompanyAccess)
  );

  const [tick, setTick] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('Timed Batch Mock Round');
  const [batchId, setBatchId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [presetId, setPresetId] = useState('');
  const [problemCount, setProblemCount] = useState(3);
  const [rows, setRows] = useState([
    { id: 'c1', url: '', title: '', difficulty: 'Easy' },
    { id: 'c2', url: '', title: '', difficulty: 'Medium' },
    { id: 'c3', url: '', title: '', difficulty: 'Medium' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  function loadFromPreset(id, count) {
    setPresetId(id);
    if (!id) return;
    const all = [...TOPIC_ROADMAPS, ...(hasCompanyAccess ? COMPANY_ROADMAPS : [])];
    const found = all.find((x) => x.id === id);
    if (!found) return;
    setTitle(`${found.title} Mock`);
    const lcProblems = found.problems.filter((p) => p.platform === 'leetcode');
    const pool = lcProblems.length >= count ? lcProblems : found.problems;
    const picked = pool.slice(0, count);
    setRows(
      picked.map((p, idx) => ({
        id: `c${idx + 1}`,
        url: p.url,
        title: p.title,
        difficulty: p.difficulty,
      }))
    );
  }

  async function handleLaunch(e) {
    e.preventDefault();
    setError('');
    const problems = rows
      .filter((r) => r.url.trim())
      .map((r, idx) => ({
        id: `c${idx + 1}`,
        url: r.url.trim(),
        title: r.title.trim(),
        difficulty: r.difficulty,
      }));
    if (problems.length === 0) return setError('Add at least 1 problem link.');

    setSaving(true);
    try {
      const res = await api.createContest({
        title: title.trim() || 'Batch Mock Contest',
        batchId: batchId || null,
        durationMinutes: Number(durationMinutes) || 60,
        problems,
      });
      onStateChanged(res.state);
      setModalOpen(false);
      showToast('Mock Contest launched!', 'success');
    } catch (err) {
      setError(err.message || 'Could not launch contest');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c) {
    if (!window.confirm(`Delete mock contest "${c.title}"?`)) return;
    try {
      const res = await api.deleteContest(c.id);
      onStateChanged(res.state);
      showToast('Mock contest removed', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-amber-400" />
          <div>
            <h3 className="text-base font-semibold text-white">Timed Batch Mock Contests ({contests.length})</h3>
            <p className="text-xs text-slate-400">
              Company-style timed coding rounds with live countdown and auto-ranked Batch leaderboard
            </p>
          </div>
        </div>
        {isOfficer && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Launch Mock Contest
          </button>
        )}
      </div>

      {contests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
          No mock contests launched yet.{isOfficer ? ' Click "Launch Mock Contest" to start a timed Batch round.' : ''}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {contests.map((c) => {
            const rem = Math.max(0, (c.secondsRemaining || 0) - tick);
            const isLive = rem > 0;
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-white">{c.title}</h4>
                      {c.batchName && (
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                          {c.batchName}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          isLive
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isLive ? `LIVE · ${formatRemaining(rem)}` : 'ENDED'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {c.durationMinutes} min · {c.problems.length} problems · by @{c.createdByUsername}
                    </p>
                  </div>
                  {isOfficer && (
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition"
                      title="Delete contest"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {c.problems.map((p, idx) => (
                    <a
                      key={p.id}
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-white hover:border-amber-500/50 hover:text-amber-300 transition"
                    >
                      <span className="font-mono text-slate-500">#{idx + 1}</span>
                      <span>{p.title}</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ))}
                </div>

                {c.leaderboard?.length > 0 && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                      <Trophy className="h-3.5 w-3.5 text-amber-400" />
                      Contest Leaderboard
                    </div>
                    <div className="divide-y divide-slate-800/80">
                      {c.leaderboard.slice(0, 6).map((row, rIdx) => (
                        <div key={row.memberId} className="flex items-center justify-between py-1.5 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-bold text-slate-500">#{rIdx + 1}</span>
                            <span className="font-medium text-white">{row.name}</span>
                          </div>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-300">
                            {row.solvedCount === row.totalCount && row.totalCount > 0 && (
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            )}
                            {row.solvedCount}/{row.totalCount}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2">
                <Timer className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-semibold text-white">Launch Timed Mock Contest</h3>
              </div>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleLaunch} className="flex-1 space-y-3.5 overflow-y-auto p-5">
              {error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Contest Title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Target Batch</label>
                  <select
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="">General (All)</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Duration</label>
                  <select
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                    <option value={90}>90 Minutes</option>
                    <option value={120}>120 Minutes</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Quick-Fill Problems</label>
                  <select
                    value={presetId}
                    onChange={(e) => loadFromPreset(e.target.value, problemCount)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="">Custom Links...</option>
                    <optgroup label="DSA Topics">
                      {TOPIC_ROADMAPS.map((t) => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                    </optgroup>
                    {hasCompanyAccess && (
                      <optgroup label="Unlocked Companies">
                        {COMPANY_ROADMAPS.map((c) => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                {rows.map((r, idx) => (
                  <div key={r.id} className="grid grid-cols-3 gap-2">
                    <input
                      type="url"
                      value={r.url}
                      onChange={(e) =>
                        setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)))
                      }
                      placeholder={`Problem ${idx + 1} URL`}
                      required={idx === 0}
                      className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={r.title}
                      onChange={(e) =>
                        setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))
                      }
                      placeholder="Title (auto)"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Start Contest
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
