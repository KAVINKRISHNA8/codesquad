import React from 'react';
import {
  X,
  ExternalLink,
  Flame,
  Trophy,
  RefreshCw,
  CheckCircle2,
  Clock,
  Layers,
  Users,
  Code2,
  Calendar,
} from 'lucide-react';
import { ROLE_META } from '../lib/roles.js';
import { formatRelativeTime, initials } from '../lib/notifications.js';
import Heatmap from './Heatmap.jsx';

export default function MemberDetailsModal({
  member,
  state,
  isSyncing = false,
  onSyncMember,
  onClose,
}) {
  if (!member) return null;

  const { todayTask, batches = [], groups = [] } = state || {};
  const roleMeta = ROLE_META[member.role] || ROLE_META.user;
  const RoleIcon = roleMeta.icon;
  const lc = member.leetcode || {};
  const gfg = member.gfg || {};

  const memberBatches = batches.filter((b) => (b.memberIds || []).includes(member.id));
  const memberGroups = groups.filter((g) => (g.memberIds || []).includes(member.id));

  const combinedSubmissions = [
    ...(lc.recentSubmissions || []).map((s, i) => ({
      id: `lc-${i}-${s.slug || s.title}`,
      title: s.title,
      platform: 'leetcode',
      url: s.url || (s.slug ? `https://leetcode.com/problems/${s.slug}/` : null),
      timestamp: s.timestamp,
      difficulty: s.difficulty,
    })),
    ...(gfg.recentSubmissions || []).map((s, i) => ({
      id: `gfg-${i}-${s.title}`,
      title: s.title,
      platform: 'gfg',
      url: s.url || null,
      timestamp: s.timestamp,
      difficulty: s.difficulty,
    })),
    ...(member.computed?.manualLogsToday || []).map((l) => ({
      id: `log-${l.id}`,
      title: l.title,
      platform: l.platform || 'other',
      url: null,
      timestamp: new Date(l.createdAt).getTime(),
      difficulty: l.difficulty,
      isManual: true,
    })),
  ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const lcEasyPct = lc.totalSolved ? (lc.easy / lc.totalSolved) * 100 : 0;
  const lcMedPct = lc.totalSolved ? (lc.medium / lc.totalSolved) * 100 : 0;
  const lcHardPct = lc.totalSolved ? (lc.hard / lc.totalSolved) * 100 : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-base font-bold text-slate-950 shadow-inner"
              style={{ backgroundColor: member.color || '#10b981' }}
            >
              {initials(member.name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-white">{member.name}</h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${roleMeta.badgeClasses}`}
                >
                  <RoleIcon className="h-3 w-3" />
                  {roleMeta.label}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                {member.leetcodeUsername ? (
                  <a
                    href={`https://leetcode.com/u/${encodeURIComponent(member.leetcodeUsername)}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-amber-400 hover:text-amber-300"
                  >
                    LC: {member.leetcodeUsername}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-slate-500">No LeetCode ID</span>
                )}
                {member.gfgUsername && (
                  <a
                    href={`https://www.geeksforgeeks.org/user/${encodeURIComponent(member.gfgUsername)}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-emerald-400 hover:text-emerald-300"
                  >
                    GFG: {member.gfgUsername}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <span className="text-[11px] text-slate-500">
                  Synced {formatRelativeTime(member.lastSyncedAt)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onSyncMember && (
              <button
                onClick={() => onSyncMember(member.id)}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`} />
                Sync
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {member.customNote && (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2 text-xs italic text-slate-300">
              "{member.customNote}"
            </p>
          )}

          {/* Top KPI Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-medium uppercase text-slate-400">All-Time Total</p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold text-white">
                <Trophy className="h-4 w-4 text-amber-400" />
                {member.computed.combinedTotal}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-medium uppercase text-slate-400">Current Streak</p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold text-white">
                <Flame className="h-4 w-4 text-orange-400" />
                {member.computed.streak}d
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-medium uppercase text-slate-400">Last 7 Days</p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold text-emerald-300">
                <Code2 className="h-4 w-4 text-emerald-400" />
                {member.computed.last7Total}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-medium uppercase text-slate-400">Last 30 Days</p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold text-sky-300">
                <Calendar className="h-4 w-4 text-sky-400" />
                {member.computed.last30Total}
              </p>
            </div>
          </div>

          {/* Assigned Daily Tasks Breakdown */}
          {todayTask && todayTask.problems?.length > 0 && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-indigo-200">
                  Today's Assigned Questions ({todayTask.title})
                </span>
                <span className="font-mono font-bold text-white">
                  {member.computed.tasksCompletedCount}/{member.computed.tasksTotalCount} (
                  {member.computed.taskProgressPct}%)
                </span>
              </div>
              <div className="space-y-1.5">
                {todayTask.problems.map((p, idx) => {
                  const compositeKey = `${todayTask.id}:${p.id}`;
                  const done =
                    member.computed.completedTaskIds.includes(compositeKey) ||
                    member.computed.completedTaskIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300'
                      }`}
                    >
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 truncate font-medium hover:underline"
                      >
                        <span className="font-mono text-[10px] text-slate-500">#{idx + 1}</span>
                        {p.title}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      {done ? (
                        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Solved
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          Pending
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* LeetCode & GFG Detailed Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">LeetCode Stats</span>
                {lc.ranking && (
                  <span className="font-mono text-[11px] text-slate-400">Rank #{lc.ranking.toLocaleString()}</span>
                )}
              </div>
              <p className="font-mono text-2xl font-bold text-white">{member.computed.totalLeetCode} solved</p>
              {lc.totalSolved > 0 ? (
                <>
                  <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                    <div className="bg-emerald-400" style={{ width: `${lcEasyPct}%` }} />
                    <div className="bg-amber-400" style={{ width: `${lcMedPct}%` }} />
                    <div className="bg-rose-500" style={{ width: `${lcHardPct}%` }} />
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-slate-300">
                    <span className="text-emerald-400">Easy: {lc.easy}</span>
                    <span className="text-amber-300">Med: {lc.medium}</span>
                    <span className="text-rose-400">Hard: {lc.hard}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Active days: {lc.totalActiveDays || 0} · LC streak: {lc.streak || 0}d
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  {member.syncStatus?.leetcode?.message || 'No LeetCode stats synced yet.'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">GeeksforGeeks Stats</span>
                {gfg.codingScore > 0 && (
                  <span className="font-mono text-[11px] text-slate-400">Score: {gfg.codingScore}</span>
                )}
              </div>
              <p className="font-mono text-2xl font-bold text-white">{member.computed.totalGfg} solved</p>
              {gfg.totalSolved > 0 ? (
                <p className="text-[11px] text-slate-400">
                  GFG streak: {gfg.streak || 0}d · Today: {member.computed.todayGfg}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  {member.syncStatus?.gfg?.message || 'No GFG handle linked.'}
                </p>
              )}
            </div>
          </div>

          {/* Batches & Groups Membership */}
          {(memberBatches.length > 0 || memberGroups.length > 0) && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-300">Batches &amp; Groups</p>
              <div className="flex flex-wrap gap-1.5">
                {memberBatches.map((b) => (
                  <span
                    key={b.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200"
                  >
                    <Layers className="h-3 w-3" />
                    Batch: {b.name}
                  </span>
                ))}
                {memberGroups.map((g) => (
                  <span
                    key={g.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200"
                  >
                    <Users className="h-3 w-3" />
                    Group: {g.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 12-Week Heatmap */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <Heatmap data={member.computed.heatmap || []} label={`${member.name}'s 12-Week Heatmap`} />
          </div>

          {/* Recent Submissions */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Recent Accepted Submissions ({combinedSubmissions.length})
            </h3>
            {combinedSubmissions.length === 0 ? (
              <p className="py-2 text-xs text-slate-500">No recent submissions recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {combinedSubmissions.slice(0, 12).map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          s.platform === 'leetcode'
                            ? 'bg-amber-500/15 text-amber-300'
                            : s.platform === 'gfg'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-indigo-500/15 text-indigo-300'
                        }`}
                      >
                        {s.platform === 'gfg' ? 'GFG' : s.platform}
                      </span>
                      {s.url ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 truncate font-medium text-white hover:text-emerald-300"
                        >
                          {s.title}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate font-medium text-white">{s.title}</span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      {formatRelativeTime(s.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
