import React from 'react';

function getCellClass(count, isSquad) {
  if (count <= 0) return 'bg-slate-800/80 border-slate-800';
  const high = isSquad ? 8 : 5;
  const mid = isSquad ? 5 : 3;
  const low = isSquad ? 2 : 1;
  if (count >= high) return 'bg-emerald-400 border-emerald-300/60 shadow-[0_0_8px_rgba(52,211,153,0.45)]';
  if (count >= mid) return 'bg-emerald-500 border-emerald-400/50';
  if (count >= low) return 'bg-emerald-600/85 border-emerald-500/40';
  return 'bg-emerald-900 border-emerald-700/50';
}

export default function Heatmap({ data = [], isSquad = false, label = 'Activity Heatmap' }) {
  // Organize 84 days into 12 columns of 7 days
  const weeks = [];
  for (let i = 0; i < data.length; i += 7) {
    weeks.push(data.slice(i, i + 7));
  }

  const total = data.reduce((sum, d) => sum + (d.count || 0), 0);
  const activeDays = data.filter((d) => (d.count || 0) > 0).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">{label}</h3>
          <p className="text-xs text-slate-400">
            <span className="font-mono text-emerald-400">{total}</span> solves across{' '}
            <span className="font-mono text-slate-200">{activeDays}</span> active days (last 12 weeks)
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <span>Less</span>
          <span className="h-3 w-3 rounded-[3px] bg-slate-800/80 border border-slate-700/70" />
          <span className="h-3 w-3 rounded-[3px] bg-emerald-900" />
          <span className="h-3 w-3 rounded-[3px] bg-emerald-600/85" />
          <span className="h-3 w-3 rounded-[3px] bg-emerald-500" />
          <span className="h-3 w-3 rounded-[3px] bg-emerald-400" />
          <span>More</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1.5">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-1.5">
              {week.map((day) => (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.count} ${day.count === 1 ? 'solve' : 'solves'}`}
                  className={`h-4 w-4 sm:h-5 sm:w-5 rounded-[4px] border transition-transform hover:scale-125 cursor-pointer ${getCellClass(
                    day.count,
                    isSquad
                  )}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
