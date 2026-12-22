import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  User,
  Flame,
  Trophy,
  Target,
  RefreshCw,
  Code2,
  ExternalLink,
  Link2,
  KeyRound,
  Activity,
  Trash2,
  Layers,
  Award,
} from 'lucide-react';
import Heatmap from './Heatmap.jsx';
import StepUpAvatar from './StepUpAvatar.jsx';
import { ROLE_META } from '../lib/roles.js';
import { formatRelativeTime, initials } from '../lib/notifications.js';
import { getCourseProgressAndBadges } from '../lib/badges.js';

function CourseBadgeIcon({ tier = 'topic' }) {
  if (tier === 'master') {
    return (
      <svg viewBox="0 0 44 44" className="h-12 w-12 shrink-0 drop-shadow" aria-hidden="true">
        <path d="M13 28 L9 41 L17 36.5 L22 41 L27 36.5 L35 41 L31 28 Z" fill="#b45309" />
        <circle cx="22" cy="19" r="14" fill="#fbbf24" stroke="#f59e0b" strokeWidth="1.8" />
        <circle cx="22" cy="19" r="10.5" fill="#fef3c7" opacity="0.35" />
        <polygon points="14,23 15.5,14 20,18 22,12 24,18 28.5,14 30,23" fill="#92400e" />
      </svg>
    );
  }
  if (tier === 'bundle') {
    return (
      <svg viewBox="0 0 44 44" className="h-12 w-12 shrink-0 drop-shadow" aria-hidden="true">
        <path d="M14 29 L11 41 L18 37 L22 41 L26 37 L33 41 L30 29 Z" fill="#4338ca" />
        <polygon points="22,4 35,11 35,25 22,32 9,25 9,11" fill="#6366f1" stroke="#a5b4fc" strokeWidth="1.8" />
        <polygon points="22,11 24.5,16.5 30.5,17.2 26,21.2 27.2,27 22,24 16.8,27 18,21.2 13.5,17.2 19.5,16.5" fill="#eef2ff" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 44 44" className="h-12 w-12 shrink-0 drop-shadow" aria-hidden="true">
      <path d="M14 28 L11 41 L18 37 L22 41 L26 37 L33 41 L30 28 Z" fill="#047857" />
      <circle cx="22" cy="18.5" r="13" fill="#10b981" stroke="#6ee7b7" strokeWidth="1.8" />
      <path d="M16 18.8 L20.2 23 L28.2 15" stroke="#ecfdf5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

function getEmblemLabel(b) {
  const map = {
    'complete-250-dsa': '250 Master',
    'core-foundations-100': '100 Core',
    'trees-strings-75': '75 Trees',
    'advanced-interview-75': '75 Adv',
    'course-arrays-hashing': 'Arrays',
    'course-two-pointers-sliding-window': '2-Ptr',
    'course-linked-list-stack-queue': 'Lists',
    'course-trees-binary-search': 'Trees',
    'course-graphs-dp': 'Graphs/DP',
    'course-recursion-backtracking': 'Recurse',
    'course-heaps-greedy': 'Heaps',
    'course-strings-tries': 'Strings',
    'course-bit-manipulation-math': 'Bits/Math',
    'course-intervals-matrix-design': 'Design',
    'course-most-asked-companies': 'Most Asked',
  };
  return map[b.id] || `${b.total} Sums`;
}

export default function UserProfileView({
  state,
  currentUser,
  onSyncMember,
  onDeleteLog,
  onOpenLinkLeetCode,
  onOpenAuth,
}) {
  const { members = [], batches = [], recentActivity = [] } = state;
  const [range, setRange] = useState(14);
  const [syncing, setSyncing] = useState(false);

  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-10 text-center space-y-3">
        <User className="mx-auto h-10 w-10 text-slate-500" />
        <h2 className="text-lg font-bold text-white">Sign in to view your Profile &amp; Stats</h2>
        <p className="mx-auto max-w-md text-xs text-slate-400">
          Your personal page shows your linked LeetCode/GFG handles, daily streak, 30-day activity graph, difficulty breakdown, and 84-day consistency heatmap.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const roleMeta = ROLE_META[currentUser.role] || ROLE_META.user;
  const RoleIcon = roleMeta.icon;
  const myMember = currentUser.memberId
    ? members.find((m) => m.id === currentUser.memberId) || null
    : null;

  const myBatches = myMember
    ? batches.filter((b) => (b.memberIds || []).includes(myMember.id))
    : [];

  const last30 = myMember?.computed?.last30 || [];
  const chartData = last30.slice(-range).map((d) => ({
    ...d,
    label: d.dateKey ? d.dateKey.slice(5) : '',
  }));

  const diffData = myMember
    ? [
        {
          name: 'Solved',
          Easy:
            (myMember.leetcode?.easy || 0) +
            (myMember.gfg?.easy || 0) +
            (myMember.gfg?.basic || 0) +
            (myMember.gfg?.school || 0),
          Medium: (myMember.leetcode?.medium || 0) + (myMember.gfg?.medium || 0),
          Hard: (myMember.leetcode?.hard || 0) + (myMember.gfg?.hard || 0),
        },
      ]
    : [];

  const myActivity = myMember
    ? recentActivity.filter((item) => item.memberId === myMember.id)
    : [];

  const { earnedBadges } = getCourseProgressAndBadges({ currentUser, member: myMember });

  async function handleSync() {
    if (!myMember || !onSyncMember) return;
    setSyncing(true);
    try {
      await onSyncMember(myMember.id);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* User Identity & Linked Handles */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold text-slate-950 shadow-inner"
              style={{ backgroundColor: myMember?.color || '#10b981' }}
            >
              {initials(currentUser.displayName || currentUser.username)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-white sm:text-xl">
                  {currentUser.displayName || currentUser.username}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${roleMeta.pillClasses}`}
                >
                  <RoleIcon className="h-3 w-3" />
                  {roleMeta.label}
                </span>
                {currentUser.hasCompanyAccess && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    <KeyRound className="h-3 w-3" />
                    Company Access
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-mono text-xs text-slate-400">@{currentUser.username}</p>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                {myMember?.leetcodeUsername ? (
                  <a
                    href={`https://leetcode.com/u/${myMember.leetcodeUsername}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] text-amber-300 hover:bg-amber-500/20 transition"
                  >
                    <Code2 className="h-3 w-3" />
                    LC: {myMember.leetcodeUsername}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : (
                  <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300">
                    No LeetCode linked
                  </span>
                )}

                {myMember?.gfgUsername && (
                  <a
                    href={`https://www.geeksforgeeks.org/user/${myMember.gfgUsername}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    <Code2 className="h-3 w-3" />
                    GFG: {myMember.gfgUsername}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}

                {myBatches.map((b) => (
                  <span
                    key={b.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] text-indigo-300"
                  >
                    <Layers className="h-3 w-3" />
                    {b.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenLinkLeetCode}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
            >
              <Link2 className="h-3.5 w-3.5 text-amber-400" />
              {myMember?.leetcodeUsername ? 'Update Handles' : 'Link LeetCode / GFG'}
            </button>
            {myMember && (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync My Stats'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Course Completion Badges */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-semibold text-white">
              Course Completion Badges ({earnedBadges.length})
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Complete any 25-Sum or Master Course in Roadmap to earn its badge
          </span>
        </div>

        {earnedBadges.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 py-4 text-center text-xs text-slate-400">
            No course badges earned yet — finish all problems in any Course on the <strong>Roadmap</strong> tab to unlock your first badge!
          </p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {earnedBadges.map((b) => (
              <div
                key={b.id}
                title={`${b.title} (${b.done}/${b.total} Completed)`}
                className={`flex w-24 flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center transition hover:scale-105 ${
                  b.tier === 'master'
                    ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
                    : b.tier === 'bundle'
                    ? 'border-indigo-400/45 bg-indigo-500/10 text-indigo-200'
                    : 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200'
                }`}
              >
                <CourseBadgeIcon tier={b.tier} />
                <span className="font-mono text-[10px] font-bold tracking-tight">
                  {getEmblemLabel(b)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {!myMember ? (
        <div className="rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/5 p-8 text-center space-y-3">
          <Code2 className="mx-auto h-8 w-8 text-amber-400" />
          <h3 className="text-base font-bold text-white">Link your LeetCode / GFG account to see your graphs</h3>
          <p className="mx-auto max-w-md text-xs text-slate-400">
            Once your coding profile is linked, this page displays your personal daily activity graph, streak, difficulty breakdown, and 84-day consistency heatmap.
          </p>
          <button
            type="button"
            onClick={onOpenLinkLeetCode}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition"
          >
            <Link2 className="h-3.5 w-3.5" />
            Link Coding Account
          </button>
        </div>
      ) : (
        <>
          <StepUpAvatar
            done={myMember.computed.todayTotal}
            total={myMember.computed.goal}
            color={myMember.color || '#10b981'}
            title={`Today's Goal Climb (${myMember.computed.todayTotal}/${myMember.computed.goal})`}
          />

          {/* Personal KPI Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Target className="h-3.5 w-3.5 text-emerald-400" />
                Today's Goal
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                {myMember.computed.todayTotal}
                <span className="text-sm text-slate-400">/{myMember.computed.goal}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {myMember.computed.status === 'safe' ? 'Daily goal met!' : `${myMember.computed.remaining} left today`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Current Streak
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-amber-300">
                {myMember.computed.streak}d
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                7d: {myMember.computed.last7Total} · 30d: {myMember.computed.last30Total}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-sky-400" />
                All-Time Solved
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                {myMember.computed.combinedTotal}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                LC {myMember.computed.totalLeetCode} · GFG {myMember.computed.totalGfg}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Activity className="h-3.5 w-3.5 text-indigo-400" />
                Today's Task
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-indigo-300">
                {myMember.computed.tasksTotalCount > 0
                  ? `${myMember.computed.tasksCompletedCount}/${myMember.computed.tasksTotalCount}`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {myMember.computed.tasksTotalCount > 0
                  ? `${myMember.computed.taskProgressPct}% completed`
                  : 'No task assigned'}
              </p>
            </div>
          </div>

          {/* Personal Activity Graph */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">My Daily Coding Activity</h2>
                <p className="text-xs text-slate-400">Your daily solves across LeetCode, GeeksforGeeks, and manual logs</p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
                {[14, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRange(d)}
                    className={`rounded-md px-2.5 py-1 font-mono font-medium transition ${
                      range === d ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#334155' }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#334155' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="lc" name="LeetCode" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="gfg" name="GeeksforGeeks" stackId="a" fill="#10b981" />
                  <Bar dataKey="manual" name="Manual Logs" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Heatmap + Difficulty Breakdown */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <Heatmap
                data={myMember.computed.heatmap}
                isSquad={false}
                label="My 84-Day Consistency Heatmap"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-white">My Difficulty Breakdown</h3>
                <p className="text-xs text-slate-400">Easy / Medium / Hard totals from your synced profiles</p>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={diffData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#334155' }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#334155' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Easy" fill="#34d399" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Medium" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Hard" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Personal Recent Submissions */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="mb-3 flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">My Recent Submissions</h3>
            </div>
            {myActivity.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500">
                No recent submissions synced yet. Click Sync My Stats above!
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {myActivity.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 truncate font-medium text-white hover:text-emerald-300"
                        >
                          {item.title}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate font-medium text-white">{item.title}</span>
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.platform === 'leetcode'
                            ? 'bg-amber-500/15 text-amber-300'
                            : item.platform === 'gfg'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-indigo-500/15 text-indigo-300'
                        }`}
                      >
                        {item.platform === 'gfg' ? 'GFG' : item.platform}
                      </span>
                      {item.difficulty && (
                        <span className="text-[10px] text-slate-400">{item.difficulty}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                      {item.isManual && item.logId && onDeleteLog && (
                        <button
                          type="button"
                          onClick={() => onDeleteLog(item.logId)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300 transition"
                          title="Delete manual log"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
