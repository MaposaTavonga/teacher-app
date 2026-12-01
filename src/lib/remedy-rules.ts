// Rules for remedy plans. Pure functions (no database), so they can be tested.

export const REMEDY_RULES = {
  strongPercent: 70, // a learner can help others with a topic at or above this
  weakPercent: 50, // below this a topic needs focus
  maxPartnersPerHelper: 2,
  changePoints: 10, // a move of this many percentage points counts as a real change
};

export type ScoreTable = Record<string, Record<string, number>>; // learnerId → topicId → %

export type SuggestedPair = {
  helperId: string; // strong in the plan's topic
  learnerId: string; // needs focus on the plan's topic
  helperTopicId: string; // what the helper helps with
  returnTopicId: string | null; // what the learner helps the helper with (mutual), if any
};

/**
 * Suggest study partners for learners who need focus on `topicId`.
 * Prefers MUTUAL pairs: each partner is strong where the other needs help,
 * so nobody is only ever "the one being helped".
 */
export function suggestPairs(topicId: string, focusIds: string[], scores: ScoreTable): SuggestedPair[] {
  const { strongPercent, weakPercent, maxPartnersPerHelper } = REMEDY_RULES;
  const focus = new Set(focusIds);
  const usage = new Map<string, number>();
  const helpers = Object.keys(scores).filter((id) => !focus.has(id) && (scores[id][topicId] ?? -1) >= strongPercent);

  const ordered = [...focusIds].sort((a, b) => (scores[a]?.[topicId] ?? 0) - (scores[b]?.[topicId] ?? 0));
  const pairs: SuggestedPair[] = [];

  for (const learnerId of ordered) {
    let best: { helperId: string; mutual: string | null; rank: number[] } | null = null;
    for (const helperId of helpers) {
      const used = usage.get(helperId) ?? 0;
      if (used >= maxPartnersPerHelper) continue;
      // Topics where the helper is weak and the learner is strong.
      const mutualTopics = Object.keys(scores[helperId])
        .filter((t) => t !== topicId && scores[helperId][t] < weakPercent && (scores[learnerId]?.[t] ?? -1) >= strongPercent)
        .sort((x, y) => scores[learnerId][y] - scores[learnerId][x]);
      const mutual = mutualTopics[0] ?? null;
      // Higher is better: mutual first, then a stronger helper, then a less busy helper.
      const rank = [mutual ? 1 : 0, scores[helperId][topicId], -used];
      if (!best || compareRank(rank, best.rank) > 0) best = { helperId, mutual, rank };
    }
    if (!best) continue;
    usage.set(best.helperId, (usage.get(best.helperId) ?? 0) + 1);
    pairs.push({ helperId: best.helperId, learnerId, helperTopicId: topicId, returnTopicId: best.mutual });
  }
  return pairs;
}

function compareRank(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export type Outcome = 'improved' | 'no_change' | 'declined' | 'pending';

/** Suggest an outcome from the score before the plan and the latest score after it. */
export function suggestOutcome(before: number | null, after: number | null): Outcome {
  if (before === null || after === null) return 'pending';
  const change = after - before;
  if (change >= REMEDY_RULES.changePoints) return 'improved';
  if (change <= -REMEDY_RULES.changePoints) return 'declined';
  return 'no_change';
}
