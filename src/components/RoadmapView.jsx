import React, { useMemo, useState, useEffect } from 'react';
import {
  Map as MapIcon,
  ExternalLink,
  CheckCircle2,
  Circle,
  Sparkles,
  Clock,
  Filter,
  Building2,
  Lock,
  KeyRound,
  Loader2,
  Send,
  BookOpen,
} from 'lucide-react';
import { TOPIC_ROADMAPS, COMPANY_ROADMAPS, COURSE_TRACKS } from '../data/roadmaps.js';
import { api } from '../lib/api.js';
import { hasRole } from '../lib/roles.js';
import StepUpAvatar from './StepUpAvatar.jsx';

const DIFF_BADGE = {
  Easy: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Hard: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const STAGES = ['Foundations', 'Core Patterns', 'Mastery'];

export default function RoadmapView({ state, currentUser, onStateChanged, onUserUpdated, onOpenAuth, showToast }) {
  const { members = [], batches = [] } = state;
  const storageKey = `codesquad_roadmap_done_${currentUser?.id || 'guest'}`;
  const isOfficer = hasRole(currentUser?.role, 'officer');

  const [roadmapMode, setRoadmapMode] = useState('topics'); // 'topics' | 'companies'
  const [courseFilter, setCourseFilter] = useState('bundles'); // 'bundles' | 'focused'
  const [selectedCourseId, setSelectedCourseId] = useState(COURSE_TRACKS[0].id);
  const bundleCourses = COURSE_TRACKS.filter((c) => c.topicIds.length > 1);
  const focusedCourses = COURSE_TRACKS.filter((c) => c.topicIds.length === 1);
  const visibleCourses = courseFilter === 'focused' ? focusedCourses : bundleCourses;
  const activeCourse = COURSE_TRACKS.find((c) => c.id === selectedCourseId) || COURSE_TRACKS[0];
  const courseTopics = TOPIC_ROADMAPS.filter((t) => activeCourse.topicIds.includes(t.id));
  const activeCatalog = roadmapMode === 'companies' && isOfficer ? COMPANY_ROADMAPS : courseTopics;
  const [selectedTopicId, setSelectedTopicId] = useState(TOPIC_ROADMAPS[0].id);
  const [companyCode, setCompanyCode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [assignBatchId, setAssignBatchId] = useState('');
  const [assignStage, setAssignStage] = useState('all'); // 'all' | 'Foundations' | 'Core Patterns' | 'Mastery'
  const [assignDurationDays, setAssignDurationDays] = useState(7);
  const [assigning, setAssigning] = useState(false);
  const hasCompanyAccess = Boolean(isOfficer && currentUser && (currentUser.role === 'admin' || currentUser.hasCompanyAccess));
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'done'
  const [platformFilter, setPlatformFilter] = useState('all'); // 'all' | 'leetcode' | 'gfg'
  const [diffFilter, setDiffFilter] = useState('all'); // 'all' | 'Easy' | 'Medium' | 'Hard'
  const [manualDoneIds, setManualDoneIds] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setManualDoneIds(raw ? JSON.parse(raw) : {});
    } catch {
      setManualDoneIds({});
    }
  }, [storageKey]);

  const myMember = currentUser?.memberId
    ? members.find((m) => m.id === currentUser.memberId) || null
    : null;

  const autoLeetSlugs = useMemo(() => {
    const subs = myMember?.leetcode?.recentSubmissions || [];
    return new Set(subs.map((s) => String(s.slug || '').toLowerCase().trim()).filter(Boolean));
  }, [myMember]);

  function toggleProblem(probId) {
    setManualDoneIds((prev) => {
      const next = { ...prev, [probId]: !prev[probId] };
      if (!next[probId]) delete next[probId];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  function markProblemsBatch(problemList, markDone = true) {
    setManualDoneIds((prev) => {
      const next = { ...prev };
      for (const p of problemList) {
        if (markDone) next[p.id] = true;
        else delete next[p.id];
      }
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  function isProblemDone(p) {
    const isAuto = p.platform === 'leetcode' && p.slug && autoLeetSlugs.has(p.slug.toLowerCase());
    const isManual = Boolean(manualDoneIds[p.id]);
    return { done: isAuto || isManual, isAuto };
  }

  const activeTopic = activeCatalog.find((t) => t.id === selectedTopicId) || activeCatalog[0];

  const topicStats = useMemo(() => {
    const map = {};
    for (const topic of [...TOPIC_ROADMAPS, ...COMPANY_ROADMAPS]) {
      let done = 0;
      for (const p of topic.problems) {
        if (isProblemDone(p).done) done++;
      }
      map[topic.id] = {
        done,
        total: topic.problems.length,
        pct: Math.round((done / topic.problems.length) * 100),
      };
    }
    return map;
  }, [autoLeetSlugs, manualDoneIds]);

  const activeStat = topicStats[activeTopic.id] || { done: 0, total: 25, pct: 0 };

  const filteredProblems = activeTopic.problems.filter((p) => {
    const { done } = isProblemDone(p);
    if (statusFilter === 'pending' && done) return false;
    if (statusFilter === 'done' && !done) return false;
    if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
    if (diffFilter !== 'all' && p.difficulty !== diffFilter) return false;
    return true;
  });

  async function handleUnlockCompanies(e) {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      const res = await api.redeemCompanyCredential(companyCode.trim());
      if (onUserUpdated && res.user) onUserUpdated(res.user);
      setCompanyCode('');
      if (showToast) showToast('Bulk Recruiting Company problems unlocked!', 'success');
    } catch (err) {
      setUnlockError(err.message || 'Invalid credential');
    } finally {
      setUnlocking(false);
    }
  }

  async function handleAssignRoadmapToBatch(e) {
    e.preventDefault();
    if (!isOfficer) return;
    const chosen =
      assignStage === 'all'
        ? activeTopic.problems
        : activeTopic.problems.filter((p) => p.stage === assignStage);
    if (chosen.length === 0) return;

    setAssigning(true);
    try {
      const stageSuffix = assignStage === 'all' ? '' : ` — ${assignStage}`;
      const res = await api.saveDailyTask({
        title: `${activeTopic.title}${stageSuffix}`.slice(0, 64),
        batchId: assignBatchId || null,
        durationDays: Number(assignDurationDays) || 7,
        problems: chosen.map((p, idx) => ({
          id: p.id || `p${idx + 1}`,
          title: p.title,
          url: p.url,
          platform: p.platform,
          difficulty: p.difficulty,
        })),
      });
      if (onStateChanged && res.state) onStateChanged(res.state);
      const targetName = assignBatchId
        ? batches.find((b) => b.id === assignBatchId)?.name || 'Batch'
        : 'General (All)';
      if (showToast) {
        showToast(`Assigned ${chosen.length} problems from "${activeTopic.title}" to ${targetName}!`, 'success');
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not assign roadmap', 'error');
    } finally {
      setAssigning(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Topic Tabs */}
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 via-slate-900 to-slate-950 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              {roadmapMode === 'companies' ? <Building2 className="h-3 w-3" /> : <MapIcon className="h-3 w-3" />}
              {roadmapMode === 'companies' ? 'Top Bulk Recruiting Companies' : '25-Problem Topic Roadmaps'}
            </span>
            <h1 className="mt-1.5 text-lg font-bold text-white sm:text-xl">
              {roadmapMode === 'companies'
                ? 'Bulk Recruiting Companies Prep (LeetCode + GFG)'
                : 'DSA Topic Mastery Roadmap (LeetCode + GFG)'}
            </h1>
            <p className="text-xs text-slate-400">
              Follow a structured 25-sum path from Foundations to Mastery. Recent LeetCode solves sync automatically; click any check circle to track GFG &amp; older solves.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-right">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">
              {roadmapMode === 'companies' ? 'Company Progress' : 'Topic Progress'}
            </p>
            <p className="font-mono text-lg font-bold text-emerald-300">
              {activeStat.done}/{activeStat.total} ({activeStat.pct}%)
            </p>
          </div>
        </div>

        {isOfficer && (
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                setRoadmapMode('topics');
                setSelectedTopicId(courseTopics[0]?.id || TOPIC_ROADMAPS[0].id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roadmapMode === 'topics'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              DSA Courses &amp; Topics ({COURSE_TRACKS.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setRoadmapMode('companies');
                setSelectedTopicId(COMPANY_ROADMAPS[0].id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roadmapMode === 'companies'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Bulk Recruiting Companies ({COMPANY_ROADMAPS.length})
            </button>
          </div>
        )}

        {roadmapMode === 'topics' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">Select a Course</span>
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setCourseFilter('bundles');
                    setSelectedCourseId(bundleCourses[0].id);
                    setSelectedTopicId(bundleCourses[0].topicIds[0]);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    courseFilter === 'bundles' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Master Courses ({bundleCourses.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCourseFilter('focused');
                    setSelectedCourseId(focusedCourses[0].id);
                    setSelectedTopicId(focusedCourses[0].topicIds[0]);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    courseFilter === 'focused' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  25-Sum Courses ({focusedCourses.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {visibleCourses.map((course) => {
                const totalProblems = course.topicIds.reduce(
                  (sum, id) => sum + (topicStats[id]?.total || 25),
                  0
                );
                const doneProblems = course.topicIds.reduce(
                  (sum, id) => sum + (topicStats[id]?.done || 0),
                  0
                );
                const pct = totalProblems > 0 ? Math.round((doneProblems / totalProblems) * 100) : 0;
                const isSelected = course.id === activeCourse.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => {
                      setSelectedCourseId(course.id);
                      if (!course.topicIds.includes(selectedTopicId)) {
                        setSelectedTopicId(course.topicIds[0]);
                      }
                    }}
                    className={`text-left rounded-xl border px-3.5 py-2.5 transition ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">{course.title}</span>
                      <span className="shrink-0 font-mono text-[10px] font-bold text-emerald-300">
                        {doneProblems}/{totalProblems}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {roadmapMode === 'companies' && !hasCompanyAccess ? (
          <div className="rounded-xl border border-amber-500/35 bg-slate-950/80 p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-300">
              <Lock className="h-4 w-4" />
              <h2 className="text-sm font-bold text-white">Admin Credential Required for Company Problems</h2>
            </div>
            <p className="text-xs text-slate-400">
              Only users with an Admin-issued credential can access the 8 Bulk Recruiting Company problem sets. Ask the Admin (<span className="font-mono text-purple-300">@kavin</span>) for a Company credential.
            </p>
            {!currentUser ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign In to Enter Credential
              </button>
            ) : (
              <form onSubmit={handleUnlockCompanies} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={companyCode}
                  onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
                  placeholder="Enter Admin credential (e.g. CSQ-COMP-XXXX-XXXX)"
                  required
                  className="w-72 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono uppercase text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={unlocking}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition"
                >
                  {unlocking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                  Unlock Company Problems
                </button>
              </form>
            )}
            {unlockError && <p className="text-xs text-rose-300">{unlockError}</p>}
          </div>
        ) : (
          <>
            {(roadmapMode === 'companies' || activeCatalog.length > 1) && (
              <div className="flex flex-wrap gap-2">
                {activeCatalog.map((topic) => {
                  const st = topicStats[topic.id];
                  const active = topic.id === activeTopic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-500 text-slate-950 shadow'
                          : 'border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <span>{topic.title}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                          active ? 'bg-emerald-700/30 text-slate-950' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {st.done}/{st.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <span>{activeTopic.subtitle}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                    <Clock className="h-3 w-3 text-emerald-400" />
                    Est. {activeTopic.estimatedDays}
                  </span>
                  {activeStat.done < activeStat.total ? (
                    <button
                      type="button"
                      onClick={() => markProblemsBatch(activeTopic.problems, true)}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
                      title="Already solved this topic earlier? Mark all as completed"
                    >
                      Mark All {activeStat.total} Solved
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => markProblemsBatch(activeTopic.problems, false)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition"
                    >
                      Reset Topic
                    </button>
                  )}
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${activeStat.pct}%` }}
                />
              </div>
            </div>

            {(() => {
              const isCompany = roadmapMode === 'companies';
              const climbDone = isCompany
                ? activeStat.done
                : activeCourse.topicIds.reduce((sum, id) => sum + (topicStats[id]?.done || 0), 0);
              const climbTotal = isCompany
                ? activeStat.total
                : activeCourse.topicIds.reduce((sum, id) => sum + (topicStats[id]?.total || 25), 0);
              const climbTitle = isCompany
                ? `${activeTopic.title} — Hiring Climb (${climbDone}/${climbTotal})`
                : `${activeCourse.title} — Course Climb (${climbDone}/${climbTotal})`;
              const courseConfig = {
                'complete-250-dsa': {
                  color: '#10b981',
                  steps: ['Start', '50 Sums', '100 Sums', '150 Sums', '200 Sums', '250 Master'],
                },
                'core-foundations-100': {
                  color: '#0ea5e9',
                  steps: ['Start', 'Arrays', 'Windows', 'Lists', 'Bits/Math', '100 Done'],
                },
                'trees-strings-75': {
                  color: '#6366f1',
                  steps: ['Start', 'Binary', 'Trees', 'Recurse', 'Tries', '75 Done'],
                },
                'advanced-interview-75': {
                  color: '#a855f7',
                  steps: ['Start', 'Graphs', 'DP', 'Heaps', 'Greedy', '75 Done'],
                },
              };
              const cfg = isCompany
                ? {
                    color: '#f59e0b',
                    steps: ['Start', 'Round 1', 'Round 2', 'Tech', 'HR', 'Offer!'],
                  }
                : courseConfig[activeCourse.id] || {
                    color: '#14b8a6',
                    steps: ['Start', '5 Sums', '10 Sums', '15 Sums', '20 Sums', '25 Done'],
                  };
              return (
                <div className="space-y-2.5">
                  <StepUpAvatar
                    done={climbDone}
                    total={climbTotal}
                    color={cfg.color}
                    steps={cfg.steps}
                    title={climbTitle}
                  />
                  {!isCompany && climbTotal > 0 && climbDone >= climbTotal && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs text-amber-200">
                      <span className="font-semibold">
                        Course Completed! Badge unlocked for "{activeCourse.title}" — view it on your Profile &amp; Roles page.
                      </span>
                      <span className="font-mono font-bold text-amber-300">
                        {climbDone}/{climbTotal}
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {isOfficer && (
              <form
                onSubmit={handleAssignRoadmapToBatch}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-500/30 bg-slate-950/75 p-3"
              >
                <span className="text-xs font-semibold text-indigo-300">Assign to Batch:</span>
                <select
                  value={assignBatchId}
                  onChange={(e) => setAssignBatchId(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="">General (All)</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Batch: {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={assignStage}
                  onChange={(e) => setAssignStage(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="all">All 25 Sums</option>
                  <option value="Foundations">Stage 1: Foundations (8 sums)</option>
                  <option value="Core Patterns">Stage 2: Core Patterns (10 sums)</option>
                  <option value="Mastery">Stage 3: Mastery (7 sums)</option>
                </select>
                <select
                  value={assignDurationDays}
                  onChange={(e) => setAssignDurationDays(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value={1}>1 Day</option>
                  <option value={3}>3 Days</option>
                  <option value={7}>1 Week</option>
                  <option value={30}>1 Month</option>
                  <option value={365}>1 Year</option>
                </select>
                <button
                  type="submit"
                  disabled={assigning}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60 transition"
                >
                  {assigning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Assign Task
                </button>
              </form>
            )}
          </>
        )}
      </div>

      {!(roadmapMode === 'companies' && !hasCompanyAccess) && (
        <>
          {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="mr-1 h-3.5 w-3.5 text-slate-400" />
          {[
            { key: 'all', label: `All (${activeTopic.problems.length})` },
            { key: 'pending', label: `Pending (${activeStat.total - activeStat.done})` },
            { key: 'done', label: `Solved (${activeStat.done})` },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setStatusFilter(opt.key)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                statusFilter === opt.key
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">All Platforms</option>
            <option value="leetcode">LeetCode Only</option>
            <option value="gfg">GFG Only</option>
          </select>

          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>
        </div>
      </div>

      {/* Stages */}
      {STAGES.map((stageName, stageIdx) => {
        const stageProblems = filteredProblems.filter((p) => p.stage === stageName);
        if (stageProblems.length === 0) return null;

        return (
          <section key={stageName} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/20 font-mono text-xs font-bold text-indigo-300">
                  {stageIdx + 1}
                </span>
                <h2 className="text-sm font-bold text-white">
                  Stage {stageIdx + 1}: {stageName}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-400">
                  {stageProblems.filter((p) => isProblemDone(p).done).length}/{stageProblems.length} done
                </span>
                <button
                  type="button"
                  onClick={() =>
                    markProblemsBatch(
                      stageProblems,
                      stageProblems.some((p) => !isProblemDone(p).done)
                    )
                  }
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300 transition"
                >
                  {stageProblems.some((p) => !isProblemDone(p).done) ? 'Mark Stage Done' : 'Unmark Stage'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {stageProblems.map((p) => {
                const { done, isAuto } = isProblemDone(p);
                const globalIndex = activeTopic.problems.findIndex((x) => x.id === p.id) + 1;

                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                      done
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleProblem(p.id)}
                        className="shrink-0 text-slate-400 hover:text-emerald-300 transition"
                        title={isAuto ? 'Auto-synced from LeetCode' : done ? 'Mark as pending' : 'Mark as solved'}
                      >
                        {done ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-600" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            #{globalIndex}
                          </span>
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1 truncate text-xs font-semibold hover:underline ${
                              done ? 'text-emerald-200' : 'text-white'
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
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {p.platform === 'gfg' ? 'GFG' : 'LeetCode'}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-semibold ${
                              DIFF_BADGE[p.difficulty] || DIFF_BADGE.Medium
                            }`}
                          >
                            {p.difficulty}
                          </span>
                          {isAuto && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 font-semibold text-emerald-300">
                              <Sparkles className="h-2.5 w-2.5" />
                              LeetCode Synced
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
        </>
      )}
    </div>
  );
}
