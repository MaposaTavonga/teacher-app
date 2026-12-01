// Studio overview: pure calculations (no database), so they can be tested.

export const OVERVIEW_RULES = {
  slipPoints: 10, // a drop of this many percentage points between assessments = slipping
  attentionFocusLearners: 3, // this many learners needing focus = class needs attention
  defaultTermDays: 91, // when no ATP term start is known
};

export type OvAssessment = {
  taskId: string;
  assessmentId: string;
  classId: string;
  title: string;
  type: string;
  date: string; // YYYY-MM-DD
  totalMarks: number;
  passPercent: number;
  enrolled: number;
  captured: number;
  average: number | null; // class average %, from marked learners
};

export type OvMark = { taskId: string; learnerId: string; percent: number | null; absent: boolean };

export type LearnerTrend = {
  learnerId: string;
  name: string;
  results: { taskId: string; percent: number | null; absent: boolean }[]; // oldest → newest, one per assessment
  latest: number | null;
  previous: number | null;
  change: number | null; // latest − previous
  average: number | null;
  belowPass: boolean; // latest result below the pass mark
  slipping: boolean; // dropped by slipPoints or more
  absences: number; // assessments missed
  followUp: boolean;
  reasons: string[];
};

export type ClassStatus = { label: 'Needs attention' | 'On track' | 'No marks yet'; tone: 'warn' | 'good' | 'plain'; reasons: string[] };

const r1 = (n: number) => Math.round(n * 10) / 10;

export function isComplete(a: OvAssessment): boolean {
  return a.enrolled > 0 && a.captured >= a.enrolled;
}

/** Start of the current term: the latest ATP term start on or before today, else ~3 months back. */
export function termStart(today: string, planStarts: (string | null | undefined)[]): string {
  const valid = planStarts.filter((d): d is string => !!d && d <= today).sort();
  if (valid.length) return valid[valid.length - 1];
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - OVERVIEW_RULES.defaultTermDays);
  return d.toISOString().slice(0, 10);
}

/** Each learner's results across a class's assessments, and who to follow up. */
export function learnerTrends(
  learners: { id: string; name: string }[],
  assessments: OvAssessment[],
  marks: OvMark[],
  passPercent = 50
): LearnerTrend[] {
  const ordered = [...assessments].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const byKey = new Map(marks.map((m) => [`${m.taskId}:${m.learnerId}`, m]));

  return learners.map((l) => {
    const results = ordered.map((a) => {
      const m = byKey.get(`${a.taskId}:${l.id}`);
      return { taskId: a.taskId, percent: m && !m.absent ? m.percent : null, absent: !!m?.absent };
    });
    const scored = results.filter((r) => r.percent !== null).map((r) => r.percent as number);
    const latest = scored.length ? scored[scored.length - 1] : null;
    const previous = scored.length > 1 ? scored[scored.length - 2] : null;
    const change = latest !== null && previous !== null ? r1(latest - previous) : null;
    const lastTask = [...ordered].reverse().find((a) => results.find((r) => r.taskId === a.taskId)?.percent !== null);
    const pass = lastTask?.passPercent ?? passPercent;
    const belowPass = latest !== null && latest < pass;
    const slipping = change !== null && change <= -OVERVIEW_RULES.slipPoints;
    const absences = results.filter((r) => r.absent).length;

    const reasons: string[] = [];
    if (belowPass) reasons.push(`Below the pass mark (${r1(latest!)}%)`);
    if (slipping) reasons.push(`Dropped ${Math.abs(change!)} points`);
    if (absences >= 2) reasons.push(`Missed ${absences} assessments`);

    return {
      learnerId: l.id,
      name: l.name,
      results,
      latest: latest === null ? null : r1(latest),
      previous: previous === null ? null : r1(previous),
      change,
      average: scored.length ? r1(scored.reduce((s, p) => s + p, 0) / scored.length) : null,
      belowPass,
      slipping,
      absences,
      followUp: reasons.length > 0,
      reasons,
    };
  });
}

/** Is a class on track? Looks at outstanding marks, the latest average and learners needing focus. */
export function classStatus(assessments: OvAssessment[], focusLearners: number): ClassStatus {
  const reasons: string[] = [];
  const outstanding = assessments.filter((a) => !isComplete(a));
  if (outstanding.length) reasons.push(`${outstanding.length} assessment${outstanding.length > 1 ? 's' : ''} need${outstanding.length > 1 ? '' : 's'} marks`);
  const latest = [...assessments].filter((a) => a.average !== null).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latest && latest.average! < latest.passPercent) reasons.push(`Latest average ${latest.average}% is below the pass mark`);
  if (focusLearners >= OVERVIEW_RULES.attentionFocusLearners) reasons.push(`${focusLearners} learners need focus on a topic`);

  if (reasons.length) return { label: 'Needs attention', tone: 'warn', reasons };
  if (!latest) return { label: 'No marks yet', tone: 'plain', reasons: [] };
  return { label: 'On track', tone: 'good', reasons: [] };
}

/** Assessments fully marked but with no class results report made yet. */
export function reportsToComplete(assessments: OvAssessment[], reported: { classId: string; assessmentId: string | null }[]): OvAssessment[] {
  const done = new Set(reported.filter((r) => r.assessmentId).map((r) => `${r.classId}:${r.assessmentId}`));
  return assessments.filter((a) => isComplete(a) && a.average !== null && !done.has(`${a.classId}:${a.assessmentId}`));
}

// ---------- Studio home: pipeline, class pulse, weakest topic ----------

export function termAverage(assessments: OvAssessment[]): number | null {
  const v = assessments.filter((a) => a.average !== null).map((a) => a.average as number);
  return v.length ? r1(v.reduce((s, x) => s + x, 0) / v.length) : null;
}

export type Stage = 'drafting' | 'marking' | 'analysed' | 'reported';
export type PipelineItem = { id: string; kind: 'paper' | 'assessment'; title: string; stage: Stage; classIds: string[]; average: number | null; date: string; captured: number; enrolled: number };

/** One item per assessment (all its classes together) plus draft papers. */
export function pipeline(
  assessments: OvAssessment[],
  reported: { classId: string; assessmentId: string | null; kind: string }[],
  drafts: { id: string; title: string; updatedAt: string }[]
): { counts: Record<Stage, number>; items: PipelineItem[] } {
  const done = new Set(reported.filter((r) => r.assessmentId && r.kind === 'assessment').map((r) => `${r.classId}:${r.assessmentId}`));
  const groups = new Map<string, OvAssessment[]>();
  for (const a of assessments) groups.set(a.assessmentId, [...(groups.get(a.assessmentId) ?? []), a]);

  const items: PipelineItem[] = [...groups.entries()].map(([id, list]) => {
    const marked = list.filter((a) => a.average !== null);
    const enrolled = list.reduce((n, a) => n + a.enrolled, 0);
    const captured = list.reduce((n, a) => n + a.captured, 0);
    const stage: Stage = list.some((a) => !isComplete(a)) ? 'marking' : list.every((a) => done.has(`${a.classId}:${a.assessmentId}`)) ? 'reported' : 'analysed';
    const avg = marked.length
      ? r1(marked.reduce((s, a) => s + a.average! * a.captured, 0) / Math.max(1, marked.reduce((n, a) => n + a.captured, 0)))
      : null;
    return { id, kind: 'assessment', title: list[0].title, stage, classIds: list.map((a) => a.classId), average: avg, date: list[0].date, captured, enrolled };
  });
  for (const d of drafts) items.push({ id: d.id, kind: 'paper', title: d.title, stage: 'drafting', classIds: [], average: null, date: d.updatedAt.slice(0, 10), captured: 0, enrolled: 0 });

  const order: Record<Stage, number> = { marking: 0, drafting: 1, analysed: 2, reported: 3 };
  items.sort((a, b) => order[a.stage] - order[b.stage] || b.date.localeCompare(a.date));
  const counts = { drafting: 0, marking: 0, analysed: 0, reported: 0 } as Record<Stage, number>;
  for (const i of items) counts[i.stage]++;
  return { counts, items };
}

export type WeakTopic = { classId: string; topicId: string; average: number; below: number; total: number };

/** The weakest topic in any class (average below the pass mark, at least 3 learners assessed). */
export function weakestTopic(rows: { classId: string; learnerId: string; topicId: string; percent: number }[], passPercent = 50): WeakTopic | null {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const key = `${r.classId}|${r.topicId}`;
    groups.set(key, [...(groups.get(key) ?? []), r.percent]);
  }
  let best: WeakTopic | null = null;
  for (const [key, ps] of groups) {
    if (ps.length < 3) continue;
    const average = r1(ps.reduce((s, p) => s + p, 0) / ps.length);
    if (average >= passPercent) continue;
    if (!best || average < best.average) {
      const [classId, topicId] = key.split('|');
      best = { classId, topicId, average, below: ps.filter((p) => p < passPercent).length, total: ps.length };
    }
  }
  return best;
}
