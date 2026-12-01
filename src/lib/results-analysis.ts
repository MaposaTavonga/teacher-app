// "Analysis of Results": the standard school format (results table by
// percentage range, bar graph, summary statistics). Pure functions, tested.

export const RANGES = [
  { label: '0–29', min: 0, max: 30, level: 1 },
  { label: '30–39', min: 30, max: 40, level: 2 },
  { label: '40–49', min: 40, max: 50, level: 3 },
  { label: '50–59', min: 50, max: 60, level: 4 },
  { label: '60–69', min: 60, max: 70, level: 5 },
  { label: '70–79', min: 70, max: 80, level: 6 },
  { label: '80–100', min: 80, max: Infinity, level: 7 },
];

export type RangeRow = { label: string; level: number; count: number; percent: number };

export type ResultsAnalysis = {
  total: number; // learners who wrote
  absent: number;
  rows: RangeRow[];
  mean: number | null;
  median: number | null;
  medianClass: string | null;
  modalClasses: { label: string; count: number }[];
  passPercent: number;
  passed: number;
  passRate: number | null;
  below50: number;
  below50Rate: number | null;
  above60: number;
  above60Rate: number | null;
  highest: number | null;
  lowest: number | null;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const rangeOf = (p: number) => RANGES.find((r) => p >= r.min && p < r.max) ?? RANGES[RANGES.length - 1];

export function analyseResults(percents: number[], passPercent: number, absent = 0): ResultsAnalysis {
  // Round to 1 decimal first so 49.96% counts as 50% the way teachers expect.
  const ps = percents.map((p) => r1(Math.max(0, Math.min(100, p)))).sort((a, b) => a - b);
  const total = ps.length;
  const rows = RANGES.map((r) => {
    const count = ps.filter((p) => p >= r.min && p < r.max).length;
    return { label: r.label, level: r.level, count, percent: total ? r1((100 * count) / total) : 0 };
  });

  const median = total ? (total % 2 ? ps[(total - 1) / 2] : r1((ps[total / 2 - 1] + ps[total / 2]) / 2)) : null;
  const top = Math.max(...rows.map((r) => r.count));
  const passed = ps.filter((p) => p >= passPercent).length;
  const below50 = ps.filter((p) => p < 50).length;
  const above60 = ps.filter((p) => p >= 60).length;
  const rate = (n: number) => (total ? r1((100 * n) / total) : null);

  return {
    total,
    absent,
    rows,
    mean: total ? r1(ps.reduce((s, p) => s + p, 0) / total) : null,
    median,
    medianClass: median === null ? null : rangeOf(median).label,
    modalClasses: total ? rows.filter((r) => r.count === top).map((r) => ({ label: r.label, count: r.count })) : [],
    passPercent,
    passed,
    passRate: rate(passed),
    below50,
    below50Rate: rate(below50),
    above60,
    above60Rate: rate(above60),
    highest: total ? ps[total - 1] : null,
    lowest: total ? ps[0] : null,
  };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const f1 = (n: number | null) => (n === null ? '—' : n.toFixed(1));

/** Bar graph as SVG (prints crisply in the PDF). */
export function barGraphSvg(rows: RangeRow[], title: string): string {
  const W = 640;
  const H = 300;
  const left = 50;
  const bottom = 50;
  const top = 34;
  const plotW = W - left - 20;
  const plotH = H - top - bottom;
  const max = Math.max(5, ...rows.map((r) => r.count));
  const step = max <= 10 ? 2 : max <= 30 ? 5 : max <= 60 ? 10 : 20;
  const yMax = Math.ceil(max / step) * step;
  const slot = plotW / rows.length;
  const bw = slot * 0.6;
  const y = (v: number) => top + plotH - (v / yMax) * plotH;

  const ticks: string[] = [];
  for (let v = 0; v <= yMax; v += step) {
    ticks.push(`<line x1="${left - 4}" x2="${left}" y1="${y(v)}" y2="${y(v)}" stroke="#333"/><text x="${left - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end">${v}</text>`);
  }
  const bars = rows
    .map((r, i) => {
      const x = left + i * slot + (slot - bw) / 2;
      const h = (r.count / yMax) * plotH;
      return `<rect x="${x}" y="${y(r.count)}" width="${bw}" height="${h}" fill="#4472C4" stroke="#2F528F"/>
        <text x="${x + bw / 2}" y="${y(r.count) - 5}" font-size="11" text-anchor="middle">${r.count}</text>
        <text x="${x + bw / 2}" y="${top + plotH + 16}" font-size="11" text-anchor="middle">${esc(r.label.replace('–', '-'))}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" font-family="Helvetica, Arial, sans-serif">
    <text x="${W / 2}" y="18" font-size="13" font-weight="bold" text-anchor="middle">${esc(title)}</text>
    ${ticks.join('')}
    <line x1="${left}" x2="${left}" y1="${top}" y2="${top + plotH}" stroke="#333"/>
    <line x1="${left}" x2="${W - 10}" y1="${top + plotH}" y2="${top + plotH}" stroke="#333"/>
    ${bars}
    <text x="${left + plotW / 2}" y="${H - 8}" font-size="12" text-anchor="middle">Percentage Range</text>
    <text x="14" y="${top + plotH / 2}" font-size="12" text-anchor="middle" transform="rotate(-90 14 ${top + plotH / 2})">Number of Learners</text>
  </svg>`;
}

export type AnalysisDocInput = {
  schoolName: string | null;
  subjectGrade: string; // e.g. "Mathematical Literacy Grade 12"
  termLabel: string | null; // e.g. "Term 3"
  assessmentTitle: string;
  scopeLabel: string; // "All classes (9A, 9B)" or a class name
  dateLabel: string;
  totalMarks: number;
  result: ResultsAnalysis;
};

/** The printable "Analysis of Results" document. */
export function analysisDocHtml(d: AnalysisDocInput): string {
  const r = d.result;
  const modal = r.modalClasses.map((m) => `${m.label} (${m.count} learners)`).join(', ') || '—';
  const heading = `${esc(d.subjectGrade)}${d.termLabel ? ` — ${esc(d.termLabel)}` : ''}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 16mm; }
    body { font-family: 'Times New Roman', Times, serif; color: #000; font-size: 11.5pt; }
    .school { text-align: center; font-size: 20pt; font-weight: bold; color: #1F3864; margin: 0; }
    h1 { font-size: 19pt; color: #2E74B5; margin: 2mm 0 0; }
    h2 { font-size: 15pt; color: #1F3864; margin: 1mm 0; }
    h3 { font-size: 14pt; color: #2E74B5; font-weight: normal; margin: 6mm 0 2mm; }
    .total { font-size: 13pt; font-weight: bold; margin: 1mm 0; }
    .meta { font-size: 10.5pt; color: #333; margin-bottom: 2mm; }
    table { border-collapse: collapse; }
    th { background: #4472C4; color: #fff; padding: 1.3mm 2.5mm; border: 1.5px solid #000; font-weight: bold; }
    td { padding: 1.1mm 2.5mm; border: 1.5px solid #000; text-align: center; }
    tr:nth-child(even) td { background: #F2F2F2; }
    tr.total-row td { background: #D9E2F3; font-weight: bold; }
    td.l { text-align: center; }
    td.v { font-weight: bold; }
    .graph { margin: 2mm 0; }
    .foot { margin-top: 6mm; font-size: 9pt; color: #555; }
  </style></head><body>
    ${d.schoolName ? `<p class="school">${esc(d.schoolName)}</p>` : ''}
    <h1>${heading}</h1>
    <h2>Analysis of Results</h2>
    <div class="meta">${esc(d.assessmentTitle)} · ${esc(d.scopeLabel)} · ${esc(d.dateLabel)} · out of ${d.totalMarks}</div>
    <p class="total">Total Learners: ${r.total}${r.absent ? ` <span style="font-weight:normal;font-size:11pt">(${r.absent} absent, not included)</span>` : ''}</p>

    <h3>Results Table</h3>
    <table>
      <tr><th>Percentage Range</th><th>Number of Learners</th><th>Relative Frequency (%)</th></tr>
      ${r.rows.map((x) => `<tr><td>${x.label}</td><td>${x.count}</td><td>${x.percent.toFixed(1)}</td></tr>`).join('')}
      <tr class="total-row"><td>TOTAL</td><td>${r.total}</td><td>${r.total ? '100.0' : '0.0'}</td></tr>
    </table>

    <h3>Bar Graph Representation</h3>
    <div class="graph">${barGraphSvg(r.rows, `${d.subjectGrade} — Distribution of Results`)}</div>

    <h3>Summary Statistics</h3>
    <table>
      <tr><th>Statistic</th><th>Value</th></tr>
      <tr><td>Total learners</td><td class="v">${r.total}</td></tr>
      <tr><td>Mean</td><td class="v">${f1(r.mean)}%</td></tr>
      <tr><td>Median</td><td class="v">${f1(r.median)}% (${r.medianClass ?? '—'})</td></tr>
      <tr><td>Modal class</td><td class="v">${modal}</td></tr>
      <tr><td>Pass rate (≥${r.passPercent}%)</td><td class="v">${f1(r.passRate)}% (${r.passed} learners)</td></tr>
      <tr><td>Below 50% (at risk)</td><td class="v">${f1(r.below50Rate)}% (${r.below50} learners)</td></tr>
      <tr><td>60% and above</td><td class="v">${f1(r.above60Rate)}% (${r.above60} learners)</td></tr>
      <tr><td>Highest / lowest</td><td class="v">${f1(r.highest)}% / ${f1(r.lowest)}%</td></tr>
    </table>
    <div class="foot">Mean and median are worked out from each learner's actual mark, not estimated from the ranges.</div>
  </body></html>`;
}
