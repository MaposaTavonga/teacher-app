// Printable reports (HTML → PDF on the phone). Pure functions, so they can be tested.
import type { LearnerTrend, OvAssessment } from './overview';

export type ReportTopic = { name: string; average: number | null };
export type ReportQuestion = { label: string; maxMarks: number; topicName: string | null; average: number | null };
export type LearnerTopic = { topicName: string; percent: number; gap: 'missed_lessons' | 'struggled' | null };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${Math.round(n * 10) / 10}%`);
const date = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

const STYLE = `
  @page { size: A4; margin: 14mm; }
  body { font-family: Helvetica, Arial, sans-serif; color: #1B1F1D; font-size: 10.5pt; }
  h1 { font-size: 18pt; margin: 0 0 2mm; }
  h2 { font-size: 12.5pt; margin: 7mm 0 2mm; color: #0F6E5C; }
  .sub { color: #5B635E; margin-bottom: 4mm; }
  .stats { display: flex; gap: 3mm; margin: 3mm 0; }
  .stat { flex: 1; border: 1px solid #DDE2DE; border-radius: 3mm; padding: 2.5mm 3mm; }
  .stat b { display: block; font-size: 15pt; }
  .stat span { color: #5B635E; font-size: 8.5pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 2mm; }
  th, td { text-align: left; padding: 1.6mm 2mm; border-bottom: 1px solid #E6E9E6; font-size: 9.5pt; }
  th { background: #F1F4F1; font-weight: bold; }
  td.n, th.n { text-align: right; }
  .low { color: #9A4508; font-weight: bold; }
  .bar { height: 3mm; background: #E6E9E6; border-radius: 2mm; }
  .bar i { display: block; height: 3mm; border-radius: 2mm; background: #0F6E5C; }
  .bar i.w { background: #C9700F; }
  .page { break-after: page; }
  .page:last-child { break-after: auto; }
  .foot { margin-top: 8mm; color: #8A918C; font-size: 8pt; }
  .note { background: #F1F4F1; border-radius: 3mm; padding: 3mm; margin-top: 3mm; }
`;

const wrap = (title: string, body: string) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`;

const bar = (p: number | null, pass: number) =>
  p === null ? '' : `<div class="bar"><i class="${p < pass ? 'w' : ''}" style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

const stat = (value: string, label: string) => `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;

/** Results for one assessment in one class. */
export function assessmentReportHtml(opts: {
  schoolName?: string | null;
  className: string;
  assessment: OvAssessment;
  trends: LearnerTrend[];
  topics: ReportTopic[];
  questions: ReportQuestion[];
}): string {
  const { className, assessment: a, trends, topics, questions } = opts;
  const rows = trends
    .map((t) => ({ name: t.name, r: t.results.find((x) => x.taskId === a.taskId) }))
    .sort((x, y) => (y.r?.percent ?? -1) - (x.r?.percent ?? -1));
  const marked = rows.filter((x) => x.r?.percent !== null && x.r?.percent !== undefined).map((x) => x.r!.percent as number);
  const passed = marked.filter((p) => p >= a.passPercent).length;
  const absent = rows.filter((x) => x.r?.absent).length;

  const body = `
    <h1>${esc(a.title)}</h1>
    <div class="sub">${esc(className)} · ${esc(date(a.date))} · out of ${a.totalMarks} · pass mark ${a.passPercent}%${opts.schoolName ? ` · ${esc(opts.schoolName)}` : ''}</div>
    <div class="stats">
      ${stat(pct(a.average), 'Class average')}
      ${stat(marked.length ? `${Math.round((100 * passed) / marked.length)}%` : '—', 'Passed')}
      ${stat(marked.length ? pct(Math.max(...marked)) : '—', 'Highest')}
      ${stat(marked.length ? pct(Math.min(...marked)) : '—', 'Lowest')}
      ${stat(String(absent), 'Absent')}
    </div>
    ${topics.length ? `<h2>Topics</h2><table><tr><th>Topic</th><th class="n">Average</th><th style="width:40%"></th></tr>
      ${topics.map((t) => `<tr><td>${esc(t.name)}</td><td class="n ${t.average !== null && t.average < a.passPercent ? 'low' : ''}">${pct(t.average)}</td><td>${bar(t.average, a.passPercent)}</td></tr>`).join('')}</table>` : ''}
    ${questions.length ? `<h2>Questions</h2><table><tr><th>Question</th><th>Topic</th><th class="n">Marks</th><th class="n">Average</th></tr>
      ${questions.map((q) => `<tr><td>${esc(q.label)}</td><td>${esc(q.topicName ?? '')}</td><td class="n">${q.maxMarks}</td><td class="n ${q.average !== null && q.average < a.passPercent ? 'low' : ''}">${pct(q.average)}</td></tr>`).join('')}</table>` : ''}
    <h2>Learners</h2>
    <table><tr><th>#</th><th>Learner</th><th class="n">Mark</th><th class="n">%</th></tr>
      ${rows
        .map((x, i) => {
          const p = x.r?.percent;
          const mark = p === null || p === undefined ? (x.r?.absent ? 'Absent' : 'Not captured') : `${Math.round((p * a.totalMarks) / 10) / 10}`;
          return `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td class="n">${esc(mark)}</td><td class="n ${p !== null && p !== undefined && p < a.passPercent ? 'low' : ''}">${p === null || p === undefined ? '' : pct(p)}</td></tr>`;
        })
        .join('')}
    </table>
    <div class="foot">Confidential: contains learner marks. Generated ${esc(date(new Date().toISOString().slice(0, 10)))}.</div>`;
  return wrap(`${a.title} – ${className}`, body);
}

/** Term summary: every learner × every assessment this term. */
export function termReportHtml(opts: { className: string; termStart: string; assessments: OvAssessment[]; trends: LearnerTrend[] }): string {
  const { className, assessments, trends } = opts;
  const pass = assessments[0]?.passPercent ?? 50;
  const sorted = [...trends].sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
  const body = `
    <h1>${esc(className)}: term summary</h1>
    <div class="sub">Assessments since ${esc(date(opts.termStart))} · ${assessments.length} assessment${assessments.length === 1 ? '' : 's'} · ${trends.length} learners</div>
    <h2>Class averages</h2>
    <table><tr><th>Assessment</th><th>Date</th><th class="n">Average</th><th style="width:35%"></th></tr>
      ${assessments.map((a) => `<tr><td>${esc(a.title)}</td><td>${esc(date(a.date))}</td><td class="n">${pct(a.average)}</td><td>${bar(a.average, a.passPercent)}</td></tr>`).join('')}
    </table>
    <h2>Learners</h2>
    <table><tr><th>Learner</th>${assessments.map((a) => `<th class="n">${esc(a.title)}</th>`).join('')}<th class="n">Average</th></tr>
      ${sorted
        .map(
          (t) =>
            `<tr><td>${esc(t.name)}</td>${t.results.map((r) => `<td class="n ${r.percent !== null && r.percent < pass ? 'low' : ''}">${r.absent ? 'Abs' : pct(r.percent)}</td>`).join('')}<td class="n"><b>${pct(t.average)}</b></td></tr>`
        )
        .join('')}
    </table>
    <div class="foot">Confidential: contains learner marks. Averages leave out assessments a learner was absent for.</div>`;
  return wrap(`${className} – term summary`, body);
}

/** One page per learner, to send home or keep on file. */
export function learnerReportsHtml(opts: {
  className: string;
  termStart: string;
  assessments: OvAssessment[];
  learners: {
    trend: LearnerTrend;
    topics: LearnerTopic[];
    attendance: { present: number; absent: number; late: number } | undefined;
  }[];
}): string {
  const pass = opts.assessments[0]?.passPercent ?? 50;
  const pages = opts.learners
    .map(({ trend: t, topics, attendance }) => {
      const sessions = attendance ? attendance.present + attendance.absent + attendance.late : 0;
      const strong = topics.filter((x) => x.percent >= 70).sort((a, b) => b.percent - a.percent);
      const work = topics.filter((x) => x.gap).sort((a, b) => a.percent - b.percent);
      return `<div class="page">
        <h1>${esc(t.name)}</h1>
        <div class="sub">${esc(opts.className)} · progress since ${esc(date(opts.termStart))}</div>
        <div class="stats">
          ${stat(pct(t.average), 'Term average')}
          ${stat(pct(t.latest), 'Latest result')}
          ${stat(sessions ? `${Math.round((100 * (attendance!.present + attendance!.late)) / sessions)}%` : '—', 'Lessons attended')}
        </div>
        <h2>Assessments</h2>
        <table><tr><th>Assessment</th><th>Date</th><th class="n">Result</th><th style="width:35%"></th></tr>
          ${opts.assessments
            .map((a, i) => {
              const r = t.results[i];
              return `<tr><td>${esc(a.title)}</td><td>${esc(date(a.date))}</td><td class="n">${r?.absent ? 'Absent' : pct(r?.percent ?? null)}</td><td>${bar(r?.percent ?? null, pass)}</td></tr>`;
            })
            .join('')}
        </table>
        ${strong.length ? `<h2>Doing well in</h2><p>${strong.map((x) => esc(x.topicName)).join(', ')}</p>` : ''}
        ${work.length ? `<h2>To work on</h2><p>${work.map((x) => `${esc(x.topicName)}${x.gap === 'missed_lessons' ? ' (missed some lessons on this topic)' : ''}`).join(', ')}</p>` : ''}
        <div class="note">Teacher's comment: ______________________________________________<br><br>______________________________________________________________</div>
        <div class="foot">Confidential: for ${esc(t.name)} and their parent or guardian only.</div>
      </div>`;
    })
    .join('');
  return wrap(`${opts.className} – learner reports`, pages);
}
