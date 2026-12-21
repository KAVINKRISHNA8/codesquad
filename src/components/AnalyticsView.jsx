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
import { ExternalLink, Trash2, Activity } from 'lucide-react';
import Heatmap from './Heatmap.jsx';
import { formatRelativeTime } from '../lib/notifications.js';
import { hasRole } from '../lib/roles.js';

export default function AnalyticsView({ state, currentUser, onDeleteLog }) {
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const { members, squadDaily, squadHeatmap, recentActivity } = state;
  const [chartMode, setChartMode] = useState('platform'); // 'platform' | 'member'
  const [heatmapTarget, setHeatmapTarget] = useState('squad');
  const [range, setRange] = useState(14); // 14 | 30

  const sliceData = squadDaily.slice(-range);

  const selectedMember = members.find((m) => m.id === heatmapTarget);
  const activeHeatmap = selectedMember ? selectedMember.computed.heatmap : squadHeatmap;
  const activeHeatmapLabel = selectedMember
    ? `${selectedMember.name}'s Consistency Heatmap`
    : 'Combined Squad Consistency Heatmap';

  const difficultyData = members.map((m) => ({
    name: m.name.split(' ')[0],
    Easy: (m.leetcode?.easy || 0) + (m.gfg?.easy || 0) + (m.gfg?.basic || 0) + (m.gfg?.school || 0),
    Medium: (m.leetcode?.medium || 0) + (m.gfg?.medium || 0),
    Hard: (m.leetcode?.hard || 0) + (m.gfg?.hard || 0),
  }));

  return (
    <div className="space-y-6">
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
                members.map((m) => (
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
              Whole Squad
            </button>
            {members.map((m) => (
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

        {recentActivity.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No recent submissions recorded yet. Sync profiles or click + Log on a friend card.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {recentActivity.map((item) => (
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
