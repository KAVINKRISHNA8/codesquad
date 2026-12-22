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
import { ExternalLink, Trash2, Activity, Layers, Users, CheckCircle2, Flame, Download, Printer } from 'lucide-react';
import Heatmap from './Heatmap.jsx';
import { formatRelativeTime } from '../lib/notifications.js';
import { hasRole } from '../lib/roles.js';
import { downloadCohortCsv, printCohortPdf } from '../lib/exportReport.js';

export default function AnalyticsView({ state, currentUser, onDeleteLog }) {
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const { members = [], batches = [], todayTasks = [], squadDaily = [], squadHeatmap = [], recentActivity = [] } = state;
  const [selectedBatchId, setSelectedBatchId] = useState('all');
  const [chartMode, setChartMode] = useState('platform'); // 'platform' | 'member'
  const [heatmapTarget, setHeatmapTarget] = useState('squad');
  const [range, setRange] = useState(14); // 14 | 30

  const selectedBatch = batches.find((b) => b.id === selectedBatchId) || null;
  const activeMemberIds = selectedBatch ? new Set(selectedBatch.memberIds || []) : null;
  const activeMembers = selectedBatch
    ? members.filter((m) => activeMemberIds.has(m.id))
    : members;

  const activeDaily = selectedBatch
    ? squadDaily.map((day, idx) => {
        const point = { dateKey: day.dateKey, label: day.label, lc: 0, gfg: 0, manual: 0, total: 0 };
        for (const m of activeMembers) {
          const d = m.computed?.last30?.[idx];
          if (!d) continue;
          point.lc += d.lc || 0;
          point.gfg += d.gfg || 0;
          point.manual += d.manual || 0;
          point.total += d.total || 0;
          point[m.id] = d.total || 0;
        }
        return point;
      })
    : squadDaily;

  const sliceData = activeDaily.slice(-range);

  const batchHeatmap = selectedBatch
    ? squadHeatmap.map((cell, idx) => ({
        dateKey: cell.dateKey,
        count: activeMembers.reduce((sum, m) => sum + (m.computed?.heatmap?.[idx]?.count || 0), 0),
      }))
    : squadHeatmap;

  const selectedMember = activeMembers.find((m) => m.id === heatmapTarget);
  const activeHeatmap = selectedMember ? selectedMember.computed.heatmap : batchHeatmap;
  const activeHeatmapLabel = selectedMember
    ? `${selectedMember.name}'s Consistency Heatmap`
    : selectedBatch
    ? `${selectedBatch.name} Consistency Heatmap`
    : 'Combined Squad Consistency Heatmap';

  const difficultyData = activeMembers.map((m) => ({
    name: m.name.split(' ')[0],
    Easy: (m.leetcode?.easy || 0) + (m.gfg?.easy || 0) + (m.gfg?.basic || 0) + (m.gfg?.school || 0),
    Medium: (m.leetcode?.medium || 0) + (m.gfg?.medium || 0),
    Hard: (m.leetcode?.hard || 0) + (m.gfg?.hard || 0),
  }));

  const filteredActivity = selectedBatch
    ? recentActivity.filter((item) => activeMemberIds.has(item.memberId))
    : recentActivity;

  return (
    <div className="space-y-6">
      {/* Export Cohort Report Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Cohort Progress Report{selectedBatch ? ` — ${selectedBatch.name}` : ' — All Visible Members'}
          </h2>
          <p className="text-[11px] text-slate-400">
            Export {activeMembers.length} member(s) progress, streaks, task completion, and totals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {batches.length > 0 && (
            <select
              aria-label="Filter export by batch"
              value={selectedBatchId}
              onChange={(e) => {
                setSelectedBatchId(e.target.value);
                setHeatmapTarget('squad');
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Batches ({members.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.stats?.memberCount ?? b.memberIds?.length ?? 0})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => downloadCohortCsv({ members: activeMembers, selectedBatch })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => printCohortPdf({ members: activeMembers, selectedBatch, settings: state.settings })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20 transition"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Batch-wise Progress Section */}
      {batches.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-sky-400" />
              <div>
                <h2 className="text-base font-semibold text-white">Batch-wise Progress</h2>
                <p className="text-xs text-slate-400">
                  Compare daily goal & task completion across Batches, or select a Batch to filter all charts
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => {
                  setSelectedBatchId('all');
                  setHeatmapTarget('squad');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedBatchId === 'all'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                All Batches ({members.length})
              </button>
              {batches.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setSelectedBatchId(b.id);
                    setHeatmapTarget('squad');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    selectedBatchId === b.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {b.name} ({b.stats?.memberCount || 0})
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {batches.map((b) => {
              const count = b.stats?.memberCount || 0;
              const safe = b.stats?.safeCount || 0;
              const goalPct = count > 0 ? Math.round((safe / count) * 100) : 0;
              const batchTask = todayTasks.find((t) => t.batchId === b.id);
              const isSelected = selectedBatchId === b.id;

              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setSelectedBatchId(isSelected ? 'all' : b.id);
                    setHeatmapTarget('squad');
                  }}
                  className={`text-left rounded-xl border p-4 transition ${
                    isSelected
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-white">{b.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      <Users className="h-3 w-3 text-sky-400" />
                      {count}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        Today's Goal Met
                      </span>
                      <span className="font-mono font-semibold text-emerald-300">
                        {safe}/{count} ({goalPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          goalPct === 100 && count > 0 ? 'bg-emerald-400' : 'bg-sky-400'
                        }`}
                        style={{ width: `${goalPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3 w-3 text-amber-400" />
                      Today: <strong className="font-mono text-white">{b.stats?.todayTotalSolves || 0}</strong>
                    </span>
                    <span>
                      Total: <strong className="font-mono text-slate-200">{b.stats?.combinedAllTime || 0}</strong>
                    </span>
                    {batchTask && (
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                        Task: {batchTask.allCompletedCount}/{count}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Daily Solves Chart */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Daily Coding Activity</h2>
            <p className="text-xs text-slate-400">Compare LeetCode vs GeeksforGeeks or individual friends</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
              <button
                onClick={() => setChartMode('platform')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartMode === 'platform' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                By Platform
              </button>
              <button
                onClick={() => setChartMode('member')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartMode === 'member' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                By Friend
              </button>
            </div>

            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
              {[14, 30].map((d) => (
                <button
                  key={d}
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
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sliceData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
              {chartMode === 'platform' ? (
                <>
                  <Bar dataKey="lc" name="LeetCode" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="gfg" name="GeeksforGeeks" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="manual" name="Manual Logs" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </>
              ) : (
                activeMembers.map((m) => (
                  <Bar key={m.id} dataKey={m.id} name={m.name} stackId="m" fill={m.color || '#10b981'} />
                ))
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Heatmap + Difficulty Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setHeatmapTarget('squad')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                heatmapTarget === 'squad'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'border border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {selectedBatch ? selectedBatch.name : 'Whole Squad'}
            </button>
            {activeMembers.map((m) => (
              <button
                key={m.id}
                onClick={() => setHeatmapTarget(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  heatmapTarget === m.id
                    ? 'bg-slate-800 text-white border border-slate-500'
                    : 'border border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.name.split(' ')[0]}
              </button>
            ))}
          </div>

          <Heatmap data={activeHeatmap} isSquad={!selectedMember} label={activeHeatmapLabel} />
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-white">Difficulty Breakdown</h3>
            <p className="text-xs text-slate-400">Easy / Medium / Hard total across synced profiles</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={difficultyData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
                <Bar dataKey="Easy" stackId="d" fill="#34d399" />
                <Bar dataKey="Medium" stackId="d" fill="#fbbf24" />
                <Bar dataKey="Hard" stackId="d" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activity Feed */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="mb-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">Recent Submissions & Logs</h3>
        </div>

        {filteredActivity.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No recent submissions recorded yet. Sync profiles or click + Log on a friend card.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredActivity.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.memberColor || '#10b981' }}
                  />
                  <span className="font-semibold text-slate-200">{item.memberName}</span>
                  <span className="text-slate-500">solved</span>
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
                    <span className="hidden text-[10px] text-slate-400 sm:inline">{item.difficulty}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500">
                    {formatRelativeTime(item.timestamp)}
                  </span>
                  {item.isManual && item.logId && (isOfficer || (currentUser?.memberId && currentUser.memberId === item.memberId)) && (
                    <button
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
    </div>
  );
}
