// Paper builder rules: cognitive levels, CAPS weighting targets and numbering.
// Pure functions, tested.

export type Level = 1 | 2 | 3 | 4;
export type LevelInfo = { level: Level; name: string; short: string; target: number | null }; // target = % of paper

/**
 * CAPS weightings of cognitive levels.
 * Mathematics Gr 4–9: 25/45/20/10. Mathematics FET (10–12): 20/35/30/15.
 * Mathematical Literacy FET: 30/30/20/20.
 * Other subjects: four general levels, no fixed target.
 */
export function levelsFor(subjectName: string, grade: number): LevelInfo[] {
  const s = subjectName.trim().toLowerCase();
  if (s.includes('literacy')) {
    return [
      { level: 1, name: 'Knowing', short: 'K', target: 30 },
      { level: 2, name: 'Routine procedures', short: 'R', target: 30 },
      { level: 3, name: 'Multi-step procedures', short: 'MS', target: 20 },
      { level: 4, name: 'Reasoning and reflecting', short: 'RR', target: 20 },
    ];
  }
  if (s.includes('math')) {
    const fet = grade >= 10;
    return [
      { level: 1, name: 'Knowledge', short: 'K', target: fet ? 20 : 25 },
      { level: 2, name: 'Routine', short: 'R', target: fet ? 35 : 45 },
      { level: 3, name: 'Complex', short: 'C', target: fet ? 30 : 20 },
      { level: 4, name: 'Problem solving', short: 'PS', target: fet ? 15 : 10 },
    ];
  }
  return [
    { level: 1, name: 'Recall', short: 'L1', target: null },
    { level: 2, name: 'Understand', short: 'L2', target: null },
    { level: 3, name: 'Apply', short: 'L3', target: null },
    { level: 4, name: 'Analyse and evaluate', short: 'L4', target: null },
  ];
}

export type PaperQ = { id: string; sectionId: string; position: number; marks: number; level: number | null; topicId: string | null; topicName?: string | null };
export type PaperS = { id: string; position: number; title: string };

export type Balance = {
  allocated: number;
  target: number;
  levels: (LevelInfo & { marks: number; percent: number; targetMarks: number | null })[];
  unlevelled: number; // marks on questions without a level
  advice: string;
  adviceTone: 'good' | 'warn';
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function balance(questions: PaperQ[], targetMarks: number, levels: LevelInfo[]): Balance {
  const allocated = r1(questions.reduce((s, q) => s + q.marks, 0));
  const rows = levels.map((l) => {
    const marks = r1(questions.filter((q) => q.level === l.level).reduce((s, q) => s + q.marks, 0));
    return {
      ...l,
      marks,
      percent: allocated ? Math.round((100 * marks) / allocated) : 0,
      targetMarks: l.target === null ? null : r1((l.target / 100) * targetMarks),
    };
  });
  const unlevelled = r1(questions.filter((q) => !q.level).reduce((s, q) => s + q.marks, 0));
  const remaining = r1(targetMarks - allocated);

  let advice = '';
  let adviceTone: Balance['adviceTone'] = 'warn';
  const withTargets = rows.filter((r) => r.targetMarks !== null);
  const short = [...withTargets].sort((a, b) => b.targetMarks! - b.marks - (a.targetMarks! - a.marks))[0];

  if (!questions.length) {
    advice = withTargets.length ? 'Add questions and give each a cognitive level. The black line shows the CAPS target.' : 'Add questions and give each a cognitive level.';
    adviceTone = 'good';
  } else if (remaining < 0) {
    advice = `The paper is ${Math.abs(remaining)} mark${Math.abs(remaining) === 1 ? '' : 's'} over the planned ${targetMarks}. Remove marks or change the total.`;
  } else if (unlevelled > 0) {
    advice = `${unlevelled} mark${unlevelled === 1 ? ' has' : 's have'} no cognitive level yet. Give each question a level to check the balance.`;
  } else if (short && remaining > 0 && short.targetMarks! - short.marks >= 1) {
    advice = `${short.name} ${short.name.endsWith('s') ? 'are' : 'is'} short. Put most of the last ${remaining} mark${remaining === 1 ? '' : 's'} there to match the CAPS target (black line).`;
  } else if (remaining > 0) {
    advice = `${remaining} mark${remaining === 1 ? '' : 's'} still to set.`;
    adviceTone = 'good';
  } else if (withTargets.length) {
    const off = withTargets.filter((r) => Math.abs(r.marks - r.targetMarks!) > Math.max(2, 0.05 * targetMarks));
    advice = off.length
      ? `All ${targetMarks} marks are set. ${off.map((r) => `${r.name} is ${r.marks > r.targetMarks! ? 'over' : 'under'} target`).join('; ')}.`
      : `All ${targetMarks} marks are set and the balance matches the CAPS targets.`;
    adviceTone = off.length ? 'warn' : 'good';
  } else {
    advice = `All ${targetMarks} marks are set.`;
    adviceTone = 'good';
  }
  return { allocated, target: targetMarks, levels: rows, unlevelled, advice, adviceTone };
}

/** "1.2" style numbers: section position . question position (both counted in order). */
export function numberQuestions(sections: PaperS[], questions: PaperQ[]): Map<string, string> {
  const out = new Map<string, string>();
  [...sections]
    .sort((a, b) => a.position - b.position)
    .forEach((s, si) => {
      questions
        .filter((q) => q.sectionId === s.id)
        .sort((a, b) => a.position - b.position)
        .forEach((q, qi) => out.set(q.id, `${si + 1}.${qi + 1}`));
    });
  return out;
}

export function sectionLetter(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}

/** Marks per topic, biggest first. */
export function topicsCovered(questions: PaperQ[]): { topicId: string; name: string; marks: number }[] {
  const m = new Map<string, { topicId: string; name: string; marks: number }>();
  for (const q of questions) {
    if (!q.topicId) continue;
    const t = m.get(q.topicId) ?? { topicId: q.topicId, name: q.topicName ?? 'Topic', marks: 0 };
    t.marks = r1(t.marks + q.marks);
    m.set(q.topicId, t);
  }
  return [...m.values()].sort((a, b) => b.marks - a.marks);
}
