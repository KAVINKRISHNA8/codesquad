import React from 'react';

const DEFAULT_STEPS = [
  { label: 'Start', pct: 0 },
  { label: 'Warmup', pct: 20 },
  { label: 'Foundations', pct: 40 },
  { label: 'Patterns', pct: 60 },
  { label: 'Mastery', pct: 80 },
  { label: 'Champion', pct: 100 },
];

export default function StepUpAvatar({
  done = 0,
  total = 25,
  color = '#10b981',
  title = 'Your Progress Climb',
  steps = null,
  compact = false,
}) {
  const activeSteps = Array.isArray(steps) && steps.length === 6 ? steps : DEFAULT_STEPS;
  const safeTotal = Math.max(1, total);
  const pct = Math.min(100, Math.max(0, Math.round((done / safeTotal) * 100)));
  const activeStep = Math.min(5, Math.floor((pct / 100) * 5));
  const isComplete = pct >= 100;

  // Staircase geometry in 320x148 SVG viewBox (leaves headroom for head & crown at step 6)
  const stepWidth = 46;
  const startX = 20;
  const baseY = 132;
  const stepHeight = 14;

  const avatarX = startX + activeStep * stepWidth + stepWidth / 2;
  const avatarFootY = baseY - (activeStep + 1) * stepHeight;

  return (
    <div className={compact ? 'mt-2 rounded-lg border border-slate-800/80 bg-slate-900/60 p-2' : 'rounded-xl border border-slate-800 bg-slate-950/75 p-3.5'}>
      {!compact && (
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-200">{title}</span>
          <span className="font-mono font-bold text-emerald-300">
            Step {activeStep + 1}/6 · {pct}%
          </span>
        </div>
      )}

      <div className="w-full overflow-hidden">
        <svg viewBox="0 0 320 148" className={compact ? 'h-20 w-full' : 'h-32 w-full'} role="img" aria-label={`2D avatar on step ${activeStep + 1} of 6`}>
          {/* Subtle background glow */}
          <defs>
            <linearGradient id="stepGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.9" />
              <stop offset="100%" stopColor="#6366f1" stopOpacity="0.85" />
            </linearGradient>
          </defs>

          {/* Ground baseline */}
          <line x1="12" y1={baseY} x2="308" y2={baseY} stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3" />

          {/* 6 Steps */}
          {activeSteps.map((st, idx) => {
            const labelText = typeof st === 'string' ? st : st.label;
            const x = startX + idx * stepWidth;
            const h = (idx + 1) * stepHeight;
            const y = baseY - h;
            const reached = idx <= activeStep;
            return (
              <g key={st.label}>
                <rect
                  x={x + 2}
                  y={y}
                  width={stepWidth - 4}
                  height={h}
                  rx="4"
                  fill={reached ? 'url(#stepGrad)' : '#273449'}
                  stroke={reached ? color : '#475569'}
                  strokeWidth="1"
                  opacity={reached ? (idx === activeStep ? 1 : 0.72) : 0.9}
                />
                <text
                  x={x + stepWidth / 2}
                  y={baseY + 11}
                  textAnchor="middle"
                  fontSize="7.5"
                  fill={reached ? '#e2e8f0' : '#94a3b8'}
                  fontFamily="monospace"
                >
                  {labelText}
                </text>
              </g>
            );
          })}

          {/* Flag / Crown at top step */}
          <g transform={`translate(${startX + 5 * stepWidth + stepWidth - 10}, ${baseY - 6 * stepHeight - 16})`}>
            <line x1="0" y1="16" x2="0" y2="0" stroke="#fbbf24" strokeWidth="2" />
            <polygon
              points="0,0 12,4.5 0,9"
              fill={isComplete ? '#fbbf24' : '#cbd5e1'}
              stroke="#0f172a"
              strokeWidth="0.6"
            />
          </g>

          {/* 2D Character Avatar (smoothly transitions along steps!) */}
          <g
            style={{
              transform: `translate(${avatarX}px, ${avatarFootY}px)`,
              transition: 'transform 550ms cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            {/* Shadow on step */}
            <ellipse cx="0" cy="0" rx="8" ry="2.2" fill="#000000" opacity="0.35" />

            {/* Subtle bounce group */}
            <g>
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0,0; 0,-2.5; 0,0"
                dur="1.4s"
                repeatCount="indefinite"
              />

              {/* Legs */}
              <line x1="-3.5" y1="-8" x2="-4.5" y2="-1" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="3.5" y1="-8" x2="4.5" y2="-1" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />

              {/* Body / Hoodie */}
              <rect x="-7" y="-20" width="14" height="13" rx="4" fill={color} />

              {/* Arms (raised when 100%!) */}
              {isComplete ? (
                <>
                  <line x1="-7" y1="-17" x2="-12" y2="-24" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="7" y1="-17" x2="12" y2="-24" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <line x1="-7" y1="-17" x2="-10" y2="-11" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="7" y1="-17" x2="10" y2="-11" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
                </>
              )}

              {/* Head */}
              <circle cx="0" cy="-27" r="7.5" fill="#fde68a" stroke="#0f172a" strokeWidth="1.2" />

              {/* Coding Visor / Eyes */}
              <rect x="-5" y="-29.5" width="10" height="4" rx="1.8" fill="#0f172a" />
              <circle cx="-2.2" cy="-27.5" r="0.9" fill="#38bdf8" />
              <circle cx="2.2" cy="-27.5" r="0.9" fill="#38bdf8" />

              {/* Smile */}
              <path d="M -2.2 -23.5 Q 0 -22 2.2 -23.5" stroke="#0f172a" strokeWidth="1.1" fill="none" strokeLinecap="round" />

              {/* Golden Crown at 100% */}
              {isComplete && (
                <polygon
                  points="-5,-35 -3,-40 0,-36.5 3,-40 5,-35"
                  fill="#fbbf24"
                  stroke="#b45309"
                  strokeWidth="0.8"
                />
              )}
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
