import React, { useState } from 'react';
import {
  Flame,
  Trophy,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  BellRing,
  Plus,
  ExternalLink,
  Pencil,
  Trash2,
  Target,
  Users,
  Code2,
  Zap,
  BellOff,
  LayoutGrid,
  List,
} from 'lucide-react';
import { formatRelativeTime, initials } from '../lib/notifications.js';
import { ROLE_META, hasRole } from '../lib/roles.js';
import TodayTaskCard from './TodayTaskCard.jsx';

function formatCountdown(deadline, tickOffsetSec = 0) {
  const totalSec = (deadline.secondsRemaining || 0) - tickOffsetSec;
  if (totalSec <= 0) {
    const overdue = Math.abs(totalSec);
    const h = Math.floor(overdue / 3600);
    const m = Math.floor((overdue % 3600) / 60);
    return { text: `${h}h ${String(m).padStart(2, '0')}m past deadline`, urgent: true, passed: true };
  }
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return {
    text: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    urgent: totalSec <= (deadline.warningMinutesBefore || 180) * 60,
    passed: false,
  };
}

const STATUS_BADGE = {
  safe: {
    label: 'Safe',
    icon: CheckCircle2,
    classes: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  progress: {
    label: 'In Progress',
    icon: Zap,
    classes: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  pending: {
    label: 'Pending',
    icon: Clock,
    classes: 'border-slate-600/50 bg-slate-800/80 text-slate-300',
  },
  risk: {
    label: 'At Risk',
    icon: AlertTriangle,
    classes: 'border-rose-500/50 bg-rose-500/15 text-rose-300 alert-pulse',
  },
  missed: {
    label: 'Missed',
    icon: AlertTriangle,
    classes: 'border-rose-600/60 bg-rose-600/20 text-rose-300',
  },
};

export default function DashboardView({
  state,
  currentUser,
  tickOffsetSec,
  syncingIds,
  onSyncMember,
  onNudge,
  onOpenLog,
  onEditMember,
  onDeleteMember,
  onSelectMember,
  onOpenAdd,
  onTestBrowserAlert,
  onStateChanged,
  showToast,
}) {
  const { summary, deadline, members, batches = [], settings } = state;
  const [leaderboardBatchId, setLeaderboardBatchId] = useState('general');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'not_solved' | 'behind' | 'progress' | 'safe'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const cd = formatCountdown(deadline, tickOffsetSec);
  const behindMembers = members.filter((m) => m.computed.status !== 'safe' && m.alertsEnabled);
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const isAdmin = hasRole(currentUser?.role, 'admin');

  const selectedBatch = batches.find((b) => b.id === leaderboardBatchId) || null;
  const batchFilteredMembers = selectedBatch
    ? members.filter((m) => (selectedBatch.memberIds || []).includes(m.id))
    : members;

  const leaderboardMembers = batchFilteredMembers.filter((m) => {
    if (statusFilter === 'not_solved') return m.computed.todayTotal === 0;
    if (statusFilter === 'behind') return m.computed.status !== 'safe';
    if (statusFilter === 'progress') return m.computed.status === 'progress';
    if (statusFilter === 'safe') return m.computed.status === 'safe';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Live Deadline & Alert Banner */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-5 sm:p-6 ${
          cd.passed && behindMembers.length > 0
            ? 'border-rose-500/50 bg-gradient-to-br from-rose-950/70 via-slate-900 to-slate-950'
            : cd.urgent && behindMembers.length > 0
            ? 'border-amber-500/45 bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-950'
            : 'border-emerald-500/30 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950'
        }`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                  behindMembers.length === 0
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : cd.passed
                    ? 'bg-rose-500/20 text-rose-300'
                    : cd.urgent
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {behindMembers.length === 0 && members.length > 0
                  ? 'All friends hit today’s goal!'
                  : cd.passed
                  ? 'Daily deadline passed'
                  : cd.urgent
                  ? 'Alert window active'
                  : 'Daily streak tracker active'}
              </span>
              <span className="text-xs text-slate-400">
                Goal: <span className="font-mono text-slate-200">{settings.dailyGoal}</span> problems/day by{' '}
                <span className="font-mono text-slate-200">{deadline.deadlineTime}</span> ({deadline.timeZone})
              </span>
            </div>

            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {members.length === 0
                ? 'Add your squad to start tracking daily streaks'
                : behindMembers.length === 0
                ? 'Squad streak is 100% locked in today!'
                : `${behindMembers.length} ${behindMembers.length === 1 ? 'friend still needs' : 'friends still need'} to solve today`}
            </h1>
            {behindMembers.length > 0 && (
              <p className="text-xs text-slate-300 sm:text-sm">
                Waiting on:{' '}
                <span className="font-semibold text-white">
                  {behindMembers.map((m) => `${m.name} (${m.computed.todayTotal}/${m.computed.goal})`).join(', ')}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/75 px-4 py-2.5 text-center">
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                {cd.passed ? 'Status' : 'Time Left Today'}
              </p>
              <p
                className={`font-mono text-lg font-bold tracking-tight sm:text-xl ${
                  cd.passed ? 'text-rose-400' : cd.urgent ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {cd.text}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {behindMembers.length > 0 && isOfficer && (
                <button
                  onClick={() => onNudge(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2.5 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 transition"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  Alert Squad
                </button>
              )}
              <button
                onClick={onTestBrowserAlert}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
              >
                <Target className="h-3.5 w-3.5 text-emerald-400" />
                Test Alert
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Today's Squad Solves</span>
            <Code2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white">{summary.todayTotalSolves}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.safeCount}/{summary.totalMembers} members hit goal
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Longest Active Streak</span>
            <Flame className="h-4 w-4 text-orange-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white">
            {summary.longestStreak} <span className="text-sm font-normal text-slate-400">days</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Combined LC + GFG</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Combined Solved</span>
            <Trophy className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white">
            {summary.combinedAllTime.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">All-time squad total</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Needs Reminder</span>
            <Users className={`h-4 w-4 ${summary.riskCount > 0 ? 'text-rose-400' : 'text-sky-400'}`} />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white">
            {summary.riskCount + summary.progressCount + summary.pendingCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.riskCount > 0 ? `${summary.riskCount} at risk right now` : `${summary.safeCount} safe today`}
          </p>
        </div>
      </div>

      {/* Today's Assigned 2-Problem Task */}
      <TodayTaskCard
        state={state}
        currentUser={currentUser}
        onStateChanged={onStateChanged}
        showToast={showToast}
      />

      {/* Leaderboard Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              {selectedBatch ? `${selectedBatch.name} Leaderboard` : 'General Squad Leaderboard'}
            </h2>
            <p className="text-xs text-slate-400">
              Ranked by today's solves, active streak, then total solved across LeetCode & GeeksforGeeks
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  viewMode === 'cards' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Card view"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  viewMode === 'table' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Compact table view"
              >
                <List className="h-3.5 w-3.5" />
                Table
              </button>
            </div>
            {isOfficer && (
              <button
                onClick={onOpenAdd}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Friend
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {batches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLeaderboardBatchId('general')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  !selectedBatch
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                General ({members.length})
              </button>
              {batches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setLeaderboardBatchId(b.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    selectedBatch?.id === b.id
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {b.name} ({b.stats?.memberCount || 0})
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          {batchFilteredMembers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: `All (${batchFilteredMembers.length})` },
                {
                  key: 'not_solved',
                  label: `Not Solved (${batchFilteredMembers.filter((m) => m.computed.todayTotal === 0).length})`,
                },
                {
                  key: 'behind',
                  label: `Behind (${batchFilteredMembers.filter((m) => m.computed.status !== 'safe').length})`,
                },
                {
                  key: 'progress',
                  label: `In Progress (${batchFilteredMembers.filter((m) => m.computed.status === 'progress').length})`,
                },
                {
                  key: 'safe',
                  label: `Goal Met (${batchFilteredMembers.filter((m) => m.computed.status === 'safe').length})`,
                },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStatusFilter(opt.key)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                    statusFilter === opt.key
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Empty State */}
      {leaderboardMembers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-white">
            {selectedBatch ? `No members in ${selectedBatch.name} yet` : 'No friends added yet'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            {selectedBatch
              ? 'Assign users to this Batch in the Batches tab to see their batch leaderboard here.'
              : "Add your LeetCode and GeeksforGeeks usernames (and your friends') to track daily progress and get streak alerts right here."}
          </p>
          {!selectedBatch && isOfficer && (
            <button
              onClick={onOpenAdd}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              <Plus className="h-4 w-4" />
              Add First Member
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/75">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Today</th>
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Streak</th>
                <th className="px-4 py-3">All-Time</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {leaderboardMembers.map((m, index) => {
                const st = STATUS_BADGE[m.computed.status] || STATUS_BADGE.pending;
                const StatusIcon = st.icon;
                const isSyncing = syncingIds.has(m.id);
                return (
                  <tr key={m.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-4 py-3 font-mono font-bold text-slate-400">#{index + 1}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectMember && onSelectMember(m)}
                        className="flex items-center gap-2 text-left font-semibold text-white hover:text-emerald-300 hover:underline"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: m.color || '#10b981' }}
                        />
                        <span>{m.name}</span>
                        {m.leetcodeUsername && (
                          <span className="font-mono text-[10px] text-amber-400/90">@{m.leetcodeUsername}</span>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-white">
                      {m.computed.todayTotal}/{m.computed.goal}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {m.computed.tasksTotalCount > 0
                        ? `${m.computed.tasksCompletedCount}/${m.computed.tasksTotalCount}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-300">{m.computed.streak}d</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{m.computed.combinedTotal}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>
                        <StatusIcon className="h-3 w-3" />
                        {st.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSyncMember(m.id)}
                        disabled={isSyncing}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                        title="Sync stats"
                      >
                        <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {leaderboardMembers.map((m, index) => {
            const st = STATUS_BADGE[m.computed.status] || STATUS_BADGE.pending;
            const StatusIcon = st.icon;
            const pct = Math.min(100, Math.round((m.computed.todayTotal / m.computed.goal) * 100));
            const lc = m.leetcode || {};
            const gfg = m.gfg || {};
            const lcEasyPct = lc.totalSolved ? (lc.easy / lc.totalSolved) * 100 : 0;
            const lcMedPct = lc.totalSolved ? (lc.medium / lc.totalSolved) * 100 : 0;
            const lcHardPct = lc.totalSolved ? (lc.hard / lc.totalSolved) * 100 : 0;
            const isSyncing = syncingIds.has(m.id);
            const roleMeta = ROLE_META[m.role] || ROLE_META.user;
            const RoleIcon = roleMeta.icon;
            const canLogForMember = isOfficer || (currentUser?.memberId && currentUser.memberId === m.id);

            return (
              <div
                key={m.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/75 p-5 transition hover:border-slate-700"
              >
                <div>
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative">
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-slate-950 shadow-inner"
                          style={{ backgroundColor: m.color || '#10b981' }}
                        >
                          {initials(m.name)}
                        </div>
                        <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-800 bg-slate-950 font-mono text-[10px] font-bold text-slate-200">
                          #{index + 1}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectMember && onSelectMember(m)}
                            className="truncate text-left text-sm font-bold text-white hover:text-emerald-300 hover:underline sm:text-base transition"
                            title="View full member details"
                          >
                            {m.name}
                          </button>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${roleMeta.badgeClasses}`}
                          >
                            <RoleIcon className="h-2.5 w-2.5" />
                            {roleMeta.label}
                          </span>
                          {m.isDemo && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                              DEMO
                            </span>
                          )}
                          {!m.alertsEnabled && (
                            <span title="Alerts muted" className="text-slate-500">
                              <BellOff className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {m.leetcodeUsername && (
                            <a
                              href={`https://leetcode.com/u/${encodeURIComponent(m.leetcodeUsername)}/`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-amber-400/90 hover:text-amber-300"
                            >
                              LC:{m.leetcodeUsername}
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                          {m.gfgUsername && (
                            <a
                              href={`https://www.geeksforgeeks.org/user/${encodeURIComponent(m.gfgUsername)}/`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-emerald-400/90 hover:text-emerald-300"
                            >
                              GFG:{m.gfgUsername}
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                          {!m.leetcodeUsername && !m.gfgUsername && (
                            <span className="inline-flex items-center gap-1.5 text-amber-300/90">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              No LeetCode / GFG ID linked
                              {canLogForMember && (
                                <button
                                  onClick={() => onEditMember(m)}
                                  className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-200 hover:bg-amber-500/30 transition"
                                >
                                  + Add ID
                                </button>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${st.classes}`}
                    >
                      <StatusIcon className="h-3 w-3" />
                      {st.label}
                    </span>
                  </div>

                  {m.customNote && (
                    <p className="mt-2.5 text-xs italic text-slate-400">"{m.customNote}"</p>
                  )}

                  {/* Today's progress bar */}
                  <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">
                        {m.computed.tasksTotalCount > 0 ? "Today's Assigned Task" : "Today's Goal Progress"}
                      </span>
                      <span className="font-mono font-semibold text-white">
                        {m.computed.tasksTotalCount > 0 ? (
                          <>
                            {m.computed.tasksCompletedCount} / {m.computed.tasksTotalCount}{' '}
                            <span className="text-emerald-400">({m.computed.taskProgressPct}%)</span>
                          </>
                        ) : (
                          <>
                            {m.computed.todayTotal} / {m.computed.goal}{' '}
                            <span className="text-slate-500">
                              ({m.computed.todayLeetCode} LC · {m.computed.todayGfg} GFG
                              {m.computed.todayManual > 0 ? ` · ${m.computed.todayManual} log` : ''})
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          m.computed.status === 'safe'
                            ? 'bg-emerald-400'
                            : m.computed.status === 'risk' || m.computed.status === 'missed'
                            ? 'bg-rose-500'
                            : 'bg-sky-400'
                        }`}
                        style={{
                          width: `${
                            m.computed.tasksTotalCount > 0
                              ? m.computed.taskProgressPct
                              : pct
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Platform stats split */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-2.5">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-amber-400">LeetCode</p>
                      <p className="mt-1 font-mono text-lg font-bold text-white">{m.computed.totalLeetCode}</p>
                      {lc.totalSolved > 0 ? (
                        <>
                          <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-800">
                            <div className="bg-emerald-400" style={{ width: `${lcEasyPct}%` }} />
                            <div className="bg-amber-400" style={{ width: `${lcMedPct}%` }} />
                            <div className="bg-rose-500" style={{ width: `${lcHardPct}%` }} />
                          </div>
                          <p className="mt-1 font-mono text-[10px] text-slate-400">
                            {lc.easy}E · {lc.medium}M · {lc.hard}H
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-[10px] text-slate-500">
                          {m.syncStatus?.leetcode?.ok === false ? 'Not synced' : '—'}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-2.5">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-400">GFG</p>
                      <p className="mt-1 font-mono text-lg font-bold text-white">{m.computed.totalGfg}</p>
                      <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                        {gfg.codingScore ? `Score: ${gfg.codingScore}` : m.syncStatus?.gfg?.ok === false ? 'Unavailable' : 'No score'}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-2.5">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-orange-400">Streak</p>
                      <p className="mt-1 flex items-center gap-1 font-mono text-lg font-bold text-white">
                        <Flame className={`h-4 w-4 ${m.computed.streak > 0 ? 'text-orange-400' : 'text-slate-600'}`} />
                        {m.computed.streak}d
                      </p>
                      <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                        {m.computed.last7Total} in 7d
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                  <span className="text-[11px] text-slate-500">
                    Synced {formatRelativeTime(m.lastSyncedAt)}
                    {m.syncStatus?.gfg?.ok === false && m.gfgUsername && (
                      <span className="ml-1.5 text-amber-400/80" title={m.syncStatus.gfg.message}>
                        · GFG manual mode
                      </span>
                    )}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {canLogForMember && (
                      <button
                        onClick={() => onOpenLog(m)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
                        title="Log a solved problem manually"
                      >
                        <Plus className="h-3 w-3" />
                        Log
                      </button>
                    )}
                    {isOfficer && (
                      <button
                        onClick={() => onNudge(m)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 transition"
                        title={`Send alert reminder to ${m.name}`}
                      >
                        <BellRing className="h-3 w-3" />
                        Nudge
                      </button>
                    )}
                    <button
                      onClick={() => onSyncMember(m.id)}
                      disabled={isSyncing}
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50 transition"
                      title="Sync live from LeetCode & GFG"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    </button>
                    {canLogForMember && (
                      <button
                        onClick={() => onEditMember(m)}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition"
                        title={isOfficer ? 'Edit member' : 'Edit my LeetCode / GFG ID'}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        onClick={() => onDeleteMember(m)}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                        title="Remove member (Admin only)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
