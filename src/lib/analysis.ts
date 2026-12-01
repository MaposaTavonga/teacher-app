// Assessment Studio: results analysis.
// Pure calculations only (no database, no network), so the numbers can be
// tested and are always worked out by code, never guessed.

export type AnalysisQuestion = {
  id: string;
  label: string;
  maxMarks: number;
  topicName: string | null;
};

export type AnalysisLearner = { id: string; name: string };

export type AnalysisClass = {
  taskId: string;
  className: string;
  learners: AnalysisLearner[];
  /** Final mark or absent, per learner id. Missing = not captured. */
  results: Record<string, { total: number | null; absent: boolean }>;
  /** Marks per question, per learner id → question id → mark. */
  questionMarks: Record<string, Record<string, number>>;
  /** Lessons missed (absent) on this assessment's topics, per learner id. */
  missedLessons: Record<string, number>;
};

export type AnalysisInput = {
  totalMarks: number;
  passPercent: number;
  questions: AnalysisQuestion[];
  classes: AnalysisClass[];
};

export type Stats = {
  enrolled: number;
  captured: number;
  marked: number;
  absent: number;
  average: number | null;
  passRate: number | null;
  passed: number;
  below: number;
  highest: number | null;
  lowest: number | null;
};

export type ClassStats = Stats & { taskId: string; className: string };

export type QuestionStats = {
  id: string;
  label: string;
  maxMarks: number;
  topicName: string | null;
  average: number | null;
  byClass: { className: string; average: number | null }[];
};

export type TopicStats = {
  topicName: string;
  average: number | null;
  byClass: { className: string; average: number | null }[];
};

export type LearnerResult = {
  learnerId: string;
  name: string;
  className: string;
  percent: number;
  missedLessons: number;
};

export type Suggestion = {
  kind: 'capture' | 'revise' | 'class-gap' | 'support' | 'extension' | 'all-good';
  text: string;
};

export type AnalysisResult = {
  overall: Stats;
  distribution: { label: string; min: number; count: number }[];
  classes: ClassStats[];
  questions: QuestionStats[];
  topics: TopicStats[];
  support: LearnerResult[]; // below the pass mark, lowest first
  extension: LearnerResult[]; // 80% and above, highest first
  suggestions: Suggestion[];
};

/** Thresholds used for suggestions, kept in one place so they're easy to tune. */
export const RULES = {
  weakTopicPercent: 50,
  classGapPoints: 15,
  extensionPercent: 80,
  missedLessonsForCatchUp: 2,
};

const BINS = [
  { label: '0–29', min: 0, max: 30 },
  { label: '30s', min: 30, max: 40 },
  { label: '40s', min: 40, max: 50 },
  { label: '50s', min: 50, max: 60 },
  { label: '60s', min: 60, max: 70 },
  { label: '70s', min: 70, max: 80 },
  { label: '80+', min: 80, max: Infinity },
];

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function statsFor(percents: number[], enrolled: number, captured: number, absent: number, passPercent: number): Stats {
  const passed = percents.filter((p) => p >= passPercent).length;
  return {
    enrolled,
    captured,
    marked: percents.length,
    absent,
    average: percents.length ? round1(avg(percents)!) : null,
    passRate: percents.length ? round1((100 * passed) / percents.length) : null,
    passed,
    below: percents.length - passed,
    highest: percents.length ? round1(Math.max(...percents)) : null,
    lowest: percents.length ? round1(Math.min(...percents)) : null,
  };
}

/** Percentage scored on a set of questions, from summed marks (not an average of averages). */
function questionPercent(cls: AnalysisClass[], questionIds: string[], maxById: Record<string, number>): number | null {
  let got = 0;
  let possible = 0;
  for (const c of cls) {
    for (const learnerId of Object.keys(c.questionMarks)) {
      if (c.results[learnerId]?.absent) continue;
      for (const qid of questionIds) {
        const m = c.questionMarks[learnerId]?.[qid];
        if (m === undefined) continue;
        got += m;
        possible += maxById[qid];
      }
    }
  }
  return possible > 0 ? round1((100 * got) / possible) : null;
}

export function analyse(input: AnalysisInput): AnalysisResult {
  const { totalMarks, passPercent, questions } = input;
  const maxById = Object.fromEntries(questions.map((q) => [q.id, q.maxMarks]));

  const allPercents: number[] = [];
  const support: LearnerResult[] = [];
  const extension: LearnerResult[] = [];
  let enrolledAll = 0;
  let capturedAll = 0;
  let absentAll = 0;

  const classes: ClassStats[] = input.classes.map((c) => {
    const percents: number[] = [];
    let captured = 0;
    let absent = 0;
    for (const l of c.learners) {
      const r = c.results[l.id];
      if (!r) continue;
      if (r.absent) {
        captured++;
        absent++;
        continue;
      }
      if (r.total === null) continue;
      captured++;
      const percent = (100 * r.total) / totalMarks;
      percents.push(percent);
      const row: LearnerResult = {
        learnerId: l.id,
        name: l.name,
        className: c.className,
        percent: round1(percent),
        missedLessons: c.missedLessons[l.id] ?? 0,
      };
      if (percent < passPercent) support.push(row);
      if (percent >= RULES.extensionPercent) extension.push(row);
    }
    allPercents.push(...percents);
    enrolledAll += c.learners.length;
    capturedAll += captured;
    absentAll += absent;
    return { taskId: c.taskId, className: c.className, ...statsFor(percents, c.learners.length, captured, absent, passPercent) };
  });

  const overall = statsFor(allPercents, enrolledAll, capturedAll, absentAll, passPercent);

  const distribution = BINS.map((b) => ({
    label: b.label,
    min: b.min,
    count: allPercents.filter((p) => p >= b.min && p < b.max).length,
  }));

  const questionStats: QuestionStats[] = questions.map((q) => ({
    id: q.id,
    label: q.label,
    maxMarks: q.maxMarks,
    topicName: q.topicName,
    average: questionPercent(input.classes, [q.id], maxById),
    byClass: input.classes.map((c) => ({ className: c.className, average: questionPercent([c], [q.id], maxById) })),
  }));

  const topicNames = [...new Set(questions.map((q) => q.topicName).filter((t): t is string => !!t))];
  const topics: TopicStats[] = topicNames
    .map((topicName) => {
      const ids = questions.filter((q) => q.topicName === topicName).map((q) => q.id);
      return {
        topicName,
        average: questionPercent(input.classes, ids, maxById),
        byClass: input.classes.map((c) => ({ className: c.className, average: questionPercent([c], ids, maxById) })),
      };
    })
    .sort((a, b) => (a.average ?? 101) - (b.average ?? 101));

  support.sort((a, b) => a.percent - b.percent);
  extension.sort((a, b) => b.percent - a.percent);

  return {
    overall,
    distribution,
    classes,
    questions: questionStats,
    topics,
    support,
    extension,
    suggestions: suggest(classes, questionStats, topics, support, extension),
  };
}

function suggest(
  classes: ClassStats[],
  questions: QuestionStats[],
  topics: TopicStats[],
  support: LearnerResult[],
  extension: LearnerResult[]
): Suggestion[] {
  const out: Suggestion[] = [];

  // 1. Unfinished capturing first: everything else depends on it.
  for (const c of classes) {
    if (c.captured < c.enrolled) {
      out.push({
        kind: 'capture',
        text: `Capture the remaining marks for ${c.className} (${c.captured} of ${c.enrolled} done) to see the full picture.`,
      });
    }
  }

  // 2. Weak topics.
  for (const t of topics) {
    if (t.average === null || t.average >= RULES.weakTopicPercent) continue;
    const weakClasses = t.byClass.filter((b) => b.average !== null && b.average < RULES.weakTopicPercent);
    const withMarks = t.byClass.filter((b) => b.average !== null);
    const who =
      weakClasses.length === withMarks.length && withMarks.length > 1
        ? `all ${withMarks.length} classes`
        : weakClasses.map((b) => b.className).join(', ');
    out.push({ kind: 'revise', text: `Revise ${t.topicName} with ${who} (${t.average}% overall).` });
  }

  // 3. Big gaps between classes. A prompt to investigate, not a judgement.
  const scored = classes.filter((c) => c.average !== null);
  if (scored.length > 1) {
    const best = scored.reduce((a, b) => (b.average! > a.average! ? b : a));
    for (const c of scored) {
      if (c === best) continue;
      const gap = round1(best.average! - c.average!);
      if (gap < RULES.classGapPoints) continue;
      const hardest = questions
        .map((q) => ({ label: q.label, avg: q.byClass.find((b) => b.className === c.className)?.average ?? null }))
        .filter((q) => q.avg !== null)
        .sort((a, b) => a.avg! - b.avg!)[0];
      out.push({
        kind: 'class-gap',
        text:
          `${c.className} is ${gap} points below ${best.className}.` +
          (hardest ? ` Start by looking at ${hardest.label} together (${hardest.avg}% in ${c.className}).` : ''),
      });
    }
  }

  // 4. Learners below the pass mark, separating missed lessons from struggling.
  if (support.length > 0) {
    const missed = support.filter((s) => s.missedLessons >= RULES.missedLessonsForCatchUp).length;
    out.push({
      kind: 'support',
      text:
        `${support.length} learner${support.length > 1 ? 's are' : ' is'} below the pass mark.` +
        (missed > 0
          ? ` ${missed} of them missed ${RULES.missedLessonsForCatchUp}+ lessons on these topics, so catch-up comes first.`
          : ''),
    });
  }

  // 5. Learners ready for more.
  if (extension.length > 0) {
    out.push({
      kind: 'extension',
      text: `${extension.length} learner${extension.length > 1 ? 's' : ''} scored ${RULES.extensionPercent}% or more and ${extension.length > 1 ? 'are' : 'is'} ready for extension work.`,
    });
  }

  if (out.length === 0) out.push({ kind: 'all-good', text: 'Nothing stands out. Results look solid across classes.' });
  return out;
}
