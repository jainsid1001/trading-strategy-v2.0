import * as XLSX from 'xlsx';
import { PRACTICE_BANNER } from './constants';
import { escapeCsvCell } from './data';
import { fmtCurrency, fmtPct, fmtPp, fmtRatio } from './format';
import { generatePlainEnglishSheet } from './parser';
import type { BacktestRun } from './types';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

export function downloadText(content: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(new Blob([content], { type: mime }), filename);
}

export function exportDailyCsv(run: BacktestRun): string {
  const lines: string[] = [];
  if (run.provenance.synthetic) lines.push(`# ${PRACTICE_BANNER}`);
  lines.push(`# Run: ${run.id} | Engine: ${run.provenance.engineVersion} | Fingerprint: ${run.provenance.resultFingerprint}`);
  lines.push('date,equity,cash,positions_value,receivables,drawdown,benchmark_equity,daily_return,benchmark_return,exposure,holdings_count');
  for (const d of run.daily) {
    lines.push(
      [
        d.date,
        d.equity.toFixed(4),
        d.cash.toFixed(4),
        d.positionsValue.toFixed(4),
        d.receivables.toFixed(4),
        d.drawdown.toFixed(6),
        d.benchmarkEquity.toFixed(4),
        d.dailyReturn.toFixed(8),
        d.benchmarkReturn.toFixed(8),
        d.exposure.toFixed(6),
        d.holdingsCount,
      ].join(',')
    );
  }
  return lines.join('\n');
}

export function exportTradesCsv(run: BacktestRun): string {
  const lines: string[] = [];
  if (run.provenance.synthetic) lines.push(`# ${PRACTICE_BANNER}`);
  lines.push('trade_id,symbol,entry_signal_date,entry_date,entry_price,exit_signal_date,exit_date,exit_price,shares,entry_fee,exit_fee,gross_pnl,net_pnl,return_pct,holding_sessions,entry_reason,exit_reason');
  for (const t of run.trades) {
    lines.push(
      [
        escapeCsvCell(t.id),
        escapeCsvCell(t.symbol),
        t.entrySignalDate,
        t.entryDate,
        t.entryPrice.toFixed(4),
        t.exitSignalDate ?? '',
        t.exitDate ?? 'OPEN',
        t.exitPrice !== null ? t.exitPrice.toFixed(4) : '',
        t.shares.toFixed(6),
        t.entryFee.toFixed(4),
        t.exitFee.toFixed(4),
        t.grossPnl.toFixed(4),
        t.netPnl.toFixed(4),
        t.returnPct.toFixed(6),
        t.holdingSessions,
        escapeCsvCell(t.entryReason),
        escapeCsvCell(t.exitReason),
      ].join(',')
    );
  }
  return lines.join('\n');
}

export function exportLedgerCsv(run: BacktestRun): string {
  const lines: string[] = [];
  if (run.provenance.synthetic) lines.push(`# ${PRACTICE_BANNER}`);
  lines.push('id,date,type,symbol,amount,balance_after,receivable_after,note');
  for (const l of run.ledger) {
    lines.push(
      [
        escapeCsvCell(l.id),
        l.date,
        l.type,
        escapeCsvCell(l.symbol ?? ''),
        l.amount.toFixed(4),
        l.balanceAfter.toFixed(4),
        l.receivableAfter.toFixed(4),
        escapeCsvCell(l.note),
      ].join(',')
    );
  }
  return lines.join('\n');
}

export function exportExcelWorkbook(run: BacktestRun): void {
  const wb = XLSX.utils.book_new();
  const m = run.metrics;

  const summaryRows = [
    ['QUANTLAB Research Report', run.name],
    ...(run.provenance.synthetic ? [['Notice', PRACTICE_BANNER]] : []),
    ['Run ID', run.id],
    ['Workspace', run.provenance.workspace],
    ['Strategy', `${run.provenance.strategyName} (v${run.provenance.strategyVersion})`],
    ['Benchmark', run.strategySnapshot.benchmarkSymbol],
    ['Date Range', `${run.provenance.startDate} to ${run.provenance.endDate}`],
    ['Engine Version', run.provenance.engineVersion],
    ['Dataset Fingerprint', run.provenance.datasetFingerprint],
    ['Result Fingerprint', run.provenance.resultFingerprint],
    ['Accounting Check', run.accounting.passed ? 'PASSED' : 'FAILED'],
    [],
    ['Metric', 'Strategy', 'Benchmark', 'Difference / Note'],
    ['Ending Wealth ($)', m.endingWealth, m.benchmarkEndingWealth, m.excessWealth],
    ['CAGR', m.cagr ?? 'Unavailable', m.benchmarkCagr ?? 'Unavailable', m.cagrDiffPp !== null ? `${m.cagrDiffPp.toFixed(2)} pp` : '—'],
    ['Max Drawdown', m.maxDrawdown, m.benchmarkMaxDrawdown, m.maxDrawdown - m.benchmarkMaxDrawdown],
    ['Sharpe Ratio (Rf=0)', m.sharpe ?? 'Unavailable', m.benchmarkSharpe ?? 'Unavailable', ''],
    ['Annualized Volatility', m.volatility ?? 'Unavailable', m.benchmarkVolatility ?? 'Unavailable', ''],
    ['Sortino Ratio', m.sortino ?? 'Unavailable', '', ''],
    ['Calmar Ratio', m.calmar ?? 'Unavailable', '', ''],
    ['Total Fees ($)', m.totalFees, '', ''],
    ['Total Dividends ($)', m.totalDividends, '', ''],
    ['Closed Trades', m.closedTradeCount, '', ''],
    ['Win Rate', m.winRate ?? 'Unavailable', '', ''],
    ['Annual Turnover', m.annualTurnover ?? 'Unavailable', '', ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

  const ruleRows = [
    ['Plain-English Rule Sheet'],
    ...generatePlainEnglishSheet(run.strategySnapshot).map((l) => [l]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ruleRows), 'Rules');

  const annualRows = run.annual.map((a) => ({
    Year: a.year,
    StrategyReturn: a.strategyReturn,
    BenchmarkReturn: a.benchmarkReturn,
    DiffPp: a.diffPp,
    StrategyEndEquity: a.strategyEndEquity,
    MaxDrawdown: a.maxDrawdown,
    Partial: a.partial ? 'Yes' : 'No',
    Sessions: a.sessions,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(annualRows), 'Annual');

  const monthlyRows = run.monthly.map((mo) => ({
    Period: mo.period,
    StrategyReturn: mo.strategyReturn,
    BenchmarkReturn: mo.benchmarkReturn,
    DiffPp: mo.diffPp,
    Partial: mo.partial ? 'Yes' : 'No',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthlyRows), 'Monthly');

  const dailyRows = run.daily.map((d) => ({
    Date: d.date,
    Equity: d.equity,
    Cash: d.cash,
    PositionsValue: d.positionsValue,
    Receivables: d.receivables,
    Drawdown: d.drawdown,
    BenchmarkEquity: d.benchmarkEquity,
    DailyReturn: d.dailyReturn,
    Exposure: d.exposure,
    HoldingsCount: d.holdingsCount,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailyRows), 'Daily Equity');

  const tradeRows = run.trades.map((t) => ({
    TradeID: t.id,
    Symbol: t.symbol,
    EntryDate: t.entryDate,
    EntryPrice: t.entryPrice,
    ExitDate: t.exitDate ?? 'OPEN',
    ExitPrice: t.exitPrice ?? '',
    Shares: t.shares,
    EntryFee: t.entryFee,
    ExitFee: t.exitFee,
    NetPnL: t.netPnl,
    ReturnPct: t.returnPct,
    HoldingSessions: t.holdingSessions,
    EntryReason: t.entryReason,
    ExitReason: t.exitReason,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tradeRows), 'Trades');

  const ddRows = run.drawdowns.slice(0, 50).map((d) => ({
    PeakDate: d.peakDate,
    TroughDate: d.troughDate,
    RecoveryDate: d.recoveryDate ?? 'Unrecovered',
    Depth: d.depth,
    PeakToTroughSessions: d.peakToTroughSessions,
    TotalUnderwaterSessions: d.totalUnderwaterSessions,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ddRows), 'Drawdowns');

  const ledgerRows = run.ledger.slice(0, 10000).map((l) => ({
    Date: l.date,
    Type: l.type,
    Symbol: l.symbol ?? '',
    Amount: l.amount,
    BalanceAfter: l.balanceAfter,
    ReceivableAfter: l.receivableAfter,
    Note: l.note,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ledgerRows), 'Cash');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `quantlab-${run.id}.xlsx`
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Self-contained interactive offline HTML report (zero external requests, safely encoded JSON).
 */
export function buildOfflineHtmlReport(run: BacktestRun): string {
  const m = run.metrics;
  const rules = generatePlainEnglishSheet(run.strategySnapshot);
  // Downsample curve safely if huge while preserving endpoints
  const step = Math.max(1, Math.floor(run.daily.length / 800));
  const series = run.daily
    .filter((_, i) => i % step === 0 || i === run.daily.length - 1)
    .map((d) => ({
      date: d.date,
      eq: Math.round(d.equity * 100) / 100,
      beq: Math.round(d.benchmarkEquity * 100) / 100,
      dd: Math.round(d.drawdown * 10000) / 100,
    }));

  const safeJson = JSON.stringify({
    runId: run.id,
    name: run.name,
    benchmark: run.strategySnapshot.benchmarkSymbol,
    series,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>QUANTLAB Offline Report — ${escapeHtml(run.name)}</title>
<style>
  :root{--bg:#121212;--sf:#1B1B1B;--bd:#2E2E2E;--tx:#ECECEC;--mu:#A3A3A3;--ac:#C79246;--pos:#4BA37E;--neg:#CF6060;}
  body{margin:0;padding:24px;background:var(--bg);color:var(--tx);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;line-height:1.5;}
  .wrap{max-width:1100px;margin:0 auto;}
  .banner{border:1px solid rgba(199,146,70,0.45);background:rgba(199,146,70,0.10);color:#E0B46C;padding:8px 12px;border-radius:6px;margin-bottom:16px;font-size:13px;}
  .card{background:var(--sf);border:1px solid var(--bd);border-radius:8px;padding:16px;margin-bottom:16px;}
  h1{font-size:22px;margin:0 0 4px;}
  h2{font-size:15px;margin:0 0 10px;color:var(--tx);}
  .meta{color:var(--mu);font-size:12px;font-family:ui-monospace,monospace;}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;}
  .kpi{border:1px solid var(--bd);border-radius:6px;padding:10px 12px;background:var(--bg);}
  .kpi-l{font-size:12px;color:var(--mu);}
  .kpi-v{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:2px;}
  table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;}
  th,td{padding:6px 8px;border-bottom:1px solid var(--bd);text-align:right;}
  th:first-child,td:first-child{text-align:left;}
  th{color:var(--mu);font-weight:500;}
  svg{width:100%;height:260px;display:block;background:var(--bg);border:1px solid var(--bd);border-radius:6px;cursor:crosshair;}
  .readout{font-family:ui-monospace,monospace;font-size:12px;color:var(--mu);min-height:18px;margin-top:6px;font-variant-numeric:tabular-nums;}
  .btn{background:var(--bg);color:var(--tx);border:1px solid var(--bd);border-radius:5px;padding:4px 10px;font-size:12px;cursor:pointer;}
  .pos{color:var(--pos);} .neg{color:var(--neg);}
</style>
</head>
<body>
<div class="wrap">
  ${run.provenance.synthetic ? `<div class="banner">${escapeHtml(PRACTICE_BANNER)}</div>` : ''}
  <div class="card">
    <h1>${escapeHtml(run.name)}</h1>
    <div class="meta">Offline Snapshot (Read-Only · Live engine required for new runs) · Run ${escapeHtml(run.id)} · ${escapeHtml(run.provenance.startDate)} → ${escapeHtml(run.provenance.endDate)} · Engine ${escapeHtml(run.provenance.engineVersion)} · FP ${escapeHtml(run.provenance.resultFingerprint)}</div>
  </div>
  <div class="card">
    <h2>Summary Metrics</h2>
    <div class="grid">
      <div class="kpi"><div class="kpi-l">Ending Wealth</div><div class="kpi-v">${escapeHtml(fmtCurrency(m.endingWealth))}</div></div>
      <div class="kpi"><div class="kpi-l">CAGR (TWR)</div><div class="kpi-v">${escapeHtml(fmtPct(m.cagr))}</div></div>
      <div class="kpi"><div class="kpi-l">Net CAGR vs ${escapeHtml(run.strategySnapshot.benchmarkSymbol)}</div><div class="kpi-v">${escapeHtml(fmtPp(m.cagrDiffPp))}</div></div>
      <div class="kpi"><div class="kpi-l">Max Drawdown</div><div class="kpi-v neg">${escapeHtml(fmtPct(m.maxDrawdown))}</div></div>
      <div class="kpi"><div class="kpi-l">Sharpe (Rf=0)</div><div class="kpi-v">${escapeHtml(fmtRatio(m.sharpe))}</div></div>
      <div class="kpi"><div class="kpi-l">Volatility (ann.)</div><div class="kpi-v">${escapeHtml(fmtPct(m.volatility))}</div></div>
    </div>
  </div>
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <h2 style="margin:0;">Wealth Curve (Solid: Strategy · Dashed: ${escapeHtml(run.strategySnapshot.benchmarkSymbol)})</h2>
      <button class="btn" id="toggleScale">Switch to Log Scale</button>
    </div>
    <svg id="chart" viewBox="0 0 1000 260" preserveAspectRatio="none"></svg>
    <div id="readout" class="readout">Hover chart to inspect date, strategy, and benchmark values</div>
  </div>
  <div class="card">
    <h2>Strategy Rules</h2>
    <ul style="margin:0;padding-left:18px;color:var(--mu);">
      ${rules.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
    </ul>
  </div>
  <div class="card">
    <h2>Annual Returns</h2>
    <table>
      <thead><tr><th>Year</th><th>Strategy</th><th>${escapeHtml(run.strategySnapshot.benchmarkSymbol)}</th><th>Diff (pp)</th><th>Max DD</th><th>End Wealth</th></tr></thead>
      <tbody>
        ${run.annual
          .map(
            (a) =>
              `<tr><td>${a.year}${a.partial ? ' (partial)' : ''}</td><td class="${a.strategyReturn >= 0 ? 'pos' : 'neg'}">${escapeHtml(fmtPct(a.strategyReturn, 2, true))}</td><td>${escapeHtml(fmtPct(a.benchmarkReturn, 2, true))}</td><td class="${a.diffPp >= 0 ? 'pos' : 'neg'}">${escapeHtml(fmtPp(a.diffPp))}</td><td class="neg">${escapeHtml(fmtPct(a.maxDrawdown))}</td><td>${escapeHtml(fmtCurrency(a.strategyEndEquity))}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>
  </div>
  <div class="card">
    <h2>Provenance & Limitations</h2>
    <div class="meta">Accounting check: ${run.accounting.passed ? 'PASSED' : 'FAILED'} (max diff $${run.accounting.maxAbsDiscrepancy.toExponential(2)}) · Total fees: ${escapeHtml(fmtCurrency(m.totalFees))} · Closed trades: ${m.closedTradeCount} · Dataset FP: ${escapeHtml(run.provenance.datasetFingerprint)}</div>
    <p style="color:var(--mu);font-size:12px;margin-top:8px;">Historical results do not establish future performance. An answer of insufficient evidence is valid. Re-open in QUANTLAB to run new backtests or interactive decision inspection.</p>
  </div>
</div>
<script>
const DATA = ${safeJson};
let isLog = false;
let chartState = null;
function fmtUsd(v) {
  return '$' + Math.round(v).toLocaleString('en-US');
}
function render() {
  const svg = document.getElementById('chart');
  const pts = DATA.series;
  if (!pts.length) return;
  const W = 1000, H = 260, P = 18;
  const vals = [];
  for (const p of pts) { vals.push(isLog ? Math.log10(Math.max(1, p.eq)) : p.eq); vals.push(isLog ? Math.log10(Math.max(1, p.beq)) : p.beq); }
  const min = Math.min(...vals), max = Math.max(...vals), span = (max - min) || 1;
  const x = (i) => P + (i / Math.max(1, pts.length - 1)) * (W - 2*P);
  const y = (v) => H - P - (((isLog ? Math.log10(Math.max(1, v)) : v) - min) / span) * (H - 2*P);
  chartState = { W, H, P, x, y, pts };
  const pS = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.eq).toFixed(1)).join(' ');
  const pB = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.beq).toFixed(1)).join(' ');
  svg.innerHTML =
    '<path d="' + pB + '" fill="none" stroke="#7D7D7D" stroke-width="1.6" stroke-dasharray="5,4"/>' +
    '<path d="' + pS + '" fill="none" stroke="#C79246" stroke-width="2.2"/>' +
    '<g id="xhair" visibility="hidden">' +
      '<line id="xv" x1="0" x2="0" y1="0" y2="' + H + '" stroke="#7A7A7A" stroke-width="1" stroke-dasharray="4,3"/>' +
      '<line id="xh" x1="0" x2="' + W + '" y1="0" y2="0" stroke="#7A7A7A" stroke-width="1" stroke-dasharray="4,3"/>' +
      '<circle id="xdS" r="4" fill="#C79246" stroke="#1B1B1B" stroke-width="1.5"/>' +
      '<circle id="xdB" r="3.5" fill="#7D7D7D" stroke="#1B1B1B" stroke-width="1.5"/>' +
    '</g>';
}
const svgEl = document.getElementById('chart');
const readoutEl = document.getElementById('readout');
svgEl.addEventListener('mousemove', function(e) {
  if (!chartState) return;
  const r = svgEl.getBoundingClientRect();
  const mx = ((e.clientX - r.left) / Math.max(1, r.width)) * chartState.W;
  const my = ((e.clientY - r.top) / Math.max(1, r.height)) * chartState.H;
  const frac = Math.max(0, Math.min(1, (mx - chartState.P) / (chartState.W - 2 * chartState.P)));
  const idx = Math.round(frac * Math.max(0, chartState.pts.length - 1));
  const pt = chartState.pts[idx];
  const cx = chartState.x(idx), cyS = chartState.y(pt.eq), cyB = chartState.y(pt.beq);
  document.getElementById('xhair').setAttribute('visibility', 'visible');
  document.getElementById('xv').setAttribute('x1', cx);
  document.getElementById('xv').setAttribute('x2', cx);
  document.getElementById('xh').setAttribute('y1', Math.max(0, Math.min(chartState.H, my)));
  document.getElementById('xh').setAttribute('y2', Math.max(0, Math.min(chartState.H, my)));
  document.getElementById('xdS').setAttribute('cx', cx);
  document.getElementById('xdS').setAttribute('cy', cyS);
  document.getElementById('xdB').setAttribute('cx', cx);
  document.getElementById('xdB').setAttribute('cy', cyB);
  readoutEl.textContent = pt.d + '  ·  Strategy: ' + fmtUsd(pt.eq) + '  ·  ' + DATA.benchmark + ': ' + fmtUsd(pt.beq);
});
svgEl.addEventListener('mouseleave', function() {
  const g = document.getElementById('xhair');
  if (g) g.setAttribute('visibility', 'hidden');
  readoutEl.textContent = 'Hover chart to inspect date, strategy, and benchmark values';
});
document.getElementById('toggleScale').onclick = function() {
  isLog = !isLog;
  this.textContent = isLog ? 'Switch to Linear Scale' : 'Switch to Log Scale';
  render();
};
render();
</script>
</body>
</html>`;
}
