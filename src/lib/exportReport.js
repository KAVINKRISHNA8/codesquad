function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCohortCsv({ members = [], selectedBatch = null }) {
  const scopeLabel = selectedBatch ? selectedBatch.name : 'all-batches';
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = [
    'Rank',
    'Name',
    'LeetCode',
    'GFG',
    'Today Solves',
    'Daily Goal',
    'Task Completed',
    'Task Total',
    'Streak (Days)',
    '7-Day Total',
    '30-Day Total',
    'All-Time Total',
    'Status',
  ];

  const rows = members.map((m, idx) => [
    idx + 1,
    m.name,
    m.leetcodeUsername || '',
    m.gfgUsername || '',
    m.computed?.todayTotal ?? 0,
    m.computed?.goal ?? 0,
    m.computed?.tasksCompletedCount ?? 0,
    m.computed?.tasksTotalCount ?? 0,
    m.computed?.streak ?? 0,
    m.computed?.last7Total ?? 0,
    m.computed?.last30Total ?? 0,
    m.computed?.combinedTotal ?? 0,
    m.computed?.status || 'pending',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `codesquad-${scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printCohortPdf({ members = [], selectedBatch = null, settings = {} }) {
  const title = selectedBatch
    ? `${settings.squadName || 'CodeSquad'} — ${selectedBatch.name} Report`
    : `${settings.squadName || 'CodeSquad'} — Cohort Progress Report`;
  const dateStr = new Date().toLocaleString();
  const safeCount = members.filter((m) => m.computed?.status === 'safe').length;
  const totalSolves = members.reduce((s, m) => s + (m.computed?.todayTotal || 0), 0);

  const tableRows = members
    .map(
      (m, idx) => `
      <tr>
        <td>#${idx + 1}</td>
        <td><strong>${m.name}</strong></td>
        <td>${m.leetcodeUsername || '—'}</td>
        <td>${m.gfgUsername || '—'}</td>
        <td>${m.computed?.todayTotal ?? 0}/${m.computed?.goal ?? 0}</td>
        <td>${m.computed?.tasksTotalCount ? `${m.computed.tasksCompletedCount}/${m.computed.tasksTotalCount}` : '—'}</td>
        <td>${m.computed?.streak ?? 0}d</td>
        <td>${m.computed?.last7Total ?? 0}</td>
        <td>${m.computed?.combinedTotal ?? 0}</td>
        <td>${(m.computed?.status || 'pending').toUpperCase()}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 16px; }
    .kpis { display: flex; gap: 16px; margin-bottom: 18px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; font-size: 12px; }
    .kpi strong { display: block; font-size: 18px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="meta">Generated on ${dateStr} · Daily Goal: ${settings.dailyGoal || 2} problems/day</div>
  <div class="kpis">
    <div class="kpi">Total Members<strong>${members.length}</strong></div>
    <div class="kpi">Daily Goal Met<strong>${safeCount}/${members.length}</strong></div>
    <div class="kpi">Today's Total Solves<strong>${totalSolves}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Rank</th><th>Student</th><th>LeetCode</th><th>GFG</th>
        <th>Today</th><th>Task</th><th>Streak</th><th>7d</th><th>All-Time</th><th>Status</th>
      </tr>
    </thead>
    <tbody>${tableRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=960,height=720');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}
