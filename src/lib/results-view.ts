// Results screen calculations (mark spread, question insight, support reasons). Pure, tested.
import type { AnalysisInput } from './analysis';

const r1 = (n: number) => Math.round(n * 10) / 10;

export const SPREAD = [
  { label: '<40', min: 0, max: 40 },
  { label: '40s', min: 40, max: 50 },
  { label: '50s', min: 50, max: 60 },
  { label: '60s', min: 60, max: 70 },
  { label: '70s', min: 70, max: 80 },
  { label: '80+', min: 80, max: Infinity },
];

/** Final percentages of marked learners, per learner id (across all classes or one). */
export function learnerPercents(input: AnalysisInput, taskId?: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of input.classes) {
    if (taskId && c.taskId !== taskId) continue;
    for (const [id, r] of Object.entries(c.results)) {
      if (!r.absent && r.total !== null) out.set(id, r1((100 * r.total) / (input.totalMarks || 1)));
    }
  }
  return out;
}

export function markSpread(percents: number[], passPercent: number) {
  return SPREAD.map((b) => ({ label: b.label, count: percents.filter((p) => p >= b.min && p < b.max).length, weak: b.max <= passPercent }));
}

export type QuestionInsight = {
  id: string;
  label: string;
  topicName: string | null;
  maxMarks: number;
  average: number | null; // %
  marked: number;
  lost: number; // learners who got less than half the marks
};

export function questionInsights(input: AnalysisInput, taskId?: string): QuestionInsight[] {
  return input.questions.map((q) => {
    const scores: number[] = [];
    for (const c of input.classes) {
      if (taskId && c.taskId !== taskId) continue;
      for (const [learnerId, marks] of Object.entries(c.questionMarks)) {
        if (c.results[learnerId]?.absent) continue;
        const m = marks[q.id];
        if (m !== undefined) scores.push(m / (q.maxMarks || 1));
      }
    }
    return {
      id: q.id,
      label: q.label,
      topicName: q.topicName,
      maxMarks: q.maxMarks,
      average: scores.length ? r1((100 * scores.reduce((s, x) => s + x, 0)) / scores.length) : null,
      marked: scores.length,
      lost: scores.filter((x) => x < 0.5).length,
    };
  });
}

/** The weakest question (below the pass mark), and what it most likely means. */
export function weakestQuestion(qs: QuestionInsight[], passPercent: number): { q: QuestionInsight; note: string; teachingGap: boolean } | null {
  const q = [...qs].filter((x) => x.average !== null && x.average < passPercent).sort((a, b) => a.average! - b.average!)[0];
  if (!q) return null;
  const teachingGap = q.marked > 0 && q.lost / q.marked >= 0.5;
  const what = q.topicName ? `${q.label} · ${q.topicName}` : q.label;
  const note = teachingGap
    ? `${what} — ${q.lost} of ${q.marked} learners lost most marks. Likely a teaching gap, not individual learners.`
    : `${what} — ${q.lost} of ${q.marked} learners lost most marks. Support those learners rather than re-teaching everyone.`;
  return { q, note, teachingGap };
}

export type SupportRow = { learnerId: string; name: string; percent: number; reasons: string[] };

/**
 * Learners below the pass mark, lowest first, with what may explain it:
 * absences this term, a drop since their previous assessment, missed lessons on these topics.
 */
export function supportRows(
  input: AnalysisInput,
  passPercent: number,
  ctx: { absences: Record<string, number>; previous: Record<string, { percent: number; title: string }> },
  taskId?: string
): SupportRow[] {
  const pct = learnerPercents(input, taskId);
  const names = new Map(input.classes.flatMap((c) => c.learners.map((l) => [l.id, l.name] as const)));
  const missed = new Map<string, number>();
  for (const c of input.classes) for (const [id, n] of Object.entries(c.missedLessons)) missed.set(id, (missed.get(id) ?? 0) + n);

  return [...pct.entries()]
    .filter(([, p]) => p < passPercent)
    .sort((a, b) => a[1] - b[1])
    .map(([id, p]) => {
      const reasons: string[] = [];
      const abs = ctx.absences[id] ?? 0;
      const prev = ctx.previous[id];
      const m = missed.get(id) ?? 0;
      if (prev && prev.percent - p >= 10) reasons.push(`Down from ${Math.round(prev.percent)}% in ${prev.title}`);
      if (m > 0) reasons.push(`missed ${m} lesson${m > 1 ? 's' : ''} on these topics`);
      else if (abs >= 2) reasons.push(`${abs} absences this term`);
      if (!reasons.length) reasons.push('Attended the lessons; needs help with the work');
      return { learnerId: id, name: names.get(id) ?? 'Learner', percent: Math.round(p), reasons: reasons.map((r, i) => (i === 0 ? r[0].toUpperCase() + r.slice(1) : r)) };
    });
}
