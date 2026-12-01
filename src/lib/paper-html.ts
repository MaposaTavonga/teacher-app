// Printable question paper and memo. Pure functions, tested.
import type { LevelInfo } from './paper-rules';

export type PrintQuestion = { number: string; text: string; marks: number; level: number | null; topicName: string | null; memo: string | null };
export type PrintSection = { letter: string; title: string; questions: PrintQuestion[] };
export type PrintPaper = {
  schoolName: string | null;
  subjectGrade: string; // "Mathematics Grade 9"
  title: string;
  dateLabel: string | null;
  durationMinutes: number | null;
  totalMarks: number;
  instructions: string | null;
  sections: PrintSection[];
  levels: LevelInfo[];
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const lines = (s: string) => esc(s).replace(/\n/g, '<br>');
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const duration = (m: number | null) => (!m ? '' : m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'}` : m > 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} minutes`);

const STYLE = `
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11.5pt; color: #000; }
  .school { text-align: center; font-size: 14pt; font-weight: bold; text-transform: uppercase; }
  .title { text-align: center; font-size: 13pt; font-weight: bold; margin: 2mm 0 1mm; }
  .meta { display: flex; justify-content: space-between; border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 2mm 0; margin: 3mm 0 4mm; font-weight: bold; }
  .name { margin: 0 0 4mm; }
  .instructions { border: 1px solid #000; padding: 3mm 4mm; margin-bottom: 5mm; }
  .instructions b { display: block; margin-bottom: 1mm; }
  h2 { font-size: 12pt; margin: 6mm 0 2mm; text-transform: uppercase; display: flex; justify-content: space-between; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: 1.8mm 0; }
  td.n { width: 12mm; font-weight: bold; }
  td.m { width: 14mm; text-align: right; font-weight: bold; white-space: nowrap; }
  td.lv { width: 16mm; text-align: right; font-size: 8.5pt; color: #555; }
  .memo-answer { background: #F3F3F3; padding: 1.5mm 2.5mm; margin-top: 1mm; border-left: 3px solid #0F6E5C; }
  .total { text-align: right; font-weight: bold; margin-top: 6mm; font-size: 12pt; border-top: 2px solid #000; padding-top: 2mm; }
  .grid { margin-top: 6mm; }
  .grid th, .grid td { border: 1px solid #000; padding: 1.5mm 2mm; font-size: 9.5pt; text-align: center; }
  .grid th { background: #EEE; }
`;

function header(p: PrintPaper, memo: boolean): string {
  return `
    ${p.schoolName ? `<div class="school">${esc(p.schoolName)}</div>` : ''}
    <div class="title">${esc(p.subjectGrade)}<br>${esc(p.title)}${memo ? '<br>MEMORANDUM' : ''}</div>
    <div class="meta"><span>Marks: ${num(p.totalMarks)}</span><span>${esc(duration(p.durationMinutes))}</span><span>${esc(p.dateLabel ?? '')}</span></div>`;
}

const sectionMarks = (s: PrintSection) => s.questions.reduce((n, q) => n + q.marks, 0);

export function paperHtml(p: PrintPaper): string {
  const body = `
    ${header(p, false)}
    <div class="name">Name: ________________________________ &nbsp; Class: ________</div>
    ${p.instructions ? `<div class="instructions"><b>Instructions</b>${lines(p.instructions)}</div>` : ''}
    ${p.sections
      .map(
        (s) => `
      <h2><span>Section ${s.letter}${s.title ? `: ${esc(s.title)}` : ''}</span><span>[${num(sectionMarks(s))}]</span></h2>
      <table>${s.questions
        .map((q) => `<tr><td class="n">${esc(q.number)}</td><td>${lines(q.text)}</td><td class="m">(${num(q.marks)})</td></tr>`)
        .join('')}</table>`
      )
      .join('')}
    <div class="total">TOTAL: ${num(p.totalMarks)}</div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(p.title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}

export function memoHtml(p: PrintPaper): string {
  const short = new Map(p.levels.map((l) => [l.level, l.short]));
  const all = p.sections.flatMap((s) => s.questions);
  const levelTotals = p.levels.map((l) => ({ ...l, marks: all.filter((q) => q.level === l.level).reduce((n, q) => n + q.marks, 0) }));
  const body = `
    ${header(p, true)}
    ${p.sections
      .map(
        (s) => `
      <h2><span>Section ${s.letter}${s.title ? `: ${esc(s.title)}` : ''}</span><span>[${num(sectionMarks(s))}]</span></h2>
      <table>${s.questions
        .map(
          (q) => `<tr><td class="n">${esc(q.number)}</td><td>${lines(q.text)}
            <div class="memo-answer">${q.memo ? lines(q.memo) : '<i>No answer written yet</i>'}</div>
            ${q.topicName ? `<div style="font-size:8.5pt;color:#555;margin-top:1mm">${esc(q.topicName)}</div>` : ''}</td>
            <td class="lv">${q.level ? esc(short.get(q.level as never) ?? '') : ''}</td><td class="m">(${num(q.marks)})</td></tr>`
        )
        .join('')}</table>`
      )
      .join('')}
    <div class="total">TOTAL: ${num(p.totalMarks)}</div>
    <table class="grid">
      <tr><th>Cognitive level</th>${levelTotals.map((l) => `<th>${esc(l.name)} (${esc(l.short)})</th>`).join('')}</tr>
      <tr><td>Marks</td>${levelTotals.map((l) => `<td>${num(l.marks)}</td>`).join('')}</tr>
      <tr><td>% of paper</td>${levelTotals.map((l) => `<td>${p.totalMarks ? Math.round((100 * l.marks) / p.totalMarks) : 0}%</td>`).join('')}</tr>
      ${p.levels.some((l) => l.target !== null) ? `<tr><td>CAPS target</td>${p.levels.map((l) => `<td>${l.target ?? '—'}%</td>`).join('')}</tr>` : ''}
    </table>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(p.title)} memo</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}
