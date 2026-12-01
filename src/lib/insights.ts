// Insights: topic map across all assessments, and remedy plans.
import { loadClassLearners, loadTeacherClasses, type ClassLearner } from './register';
import { suggestOutcome, type Outcome, type ScoreTable } from './remedy-rules';
import { supabase } from './supabase';

export type Gap = 'missed_lessons' | 'struggled' | null;

export type TopicCell = {
  topicId: string;
  topicName: string;
  percent: number;
  lessonsMissed: number;
  gap: Gap; // null = doing fine
};

export type TopicSummary = {
  topicId: string;
  topicName: string;
  average: number | null;
  assessed: number; // learners with a score on this topic
  focus: number; // learners needing focus
  missed: number; // ...because they missed lessons
  struggled: number; // ...though they attended
};

export type PlanSummary = {
  id: string;
  topicName: string;
  status: 'planned' | 'running' | 'completed' | 'cancelled';
  startedOn: string;
  followUp: string | null;
  learners: number;
  improved: number;
};

export type InsightsData = {
  classes: { id: string; name: string }[];
  classId: string | null;
  learners: ClassLearner[];
  topics: TopicSummary[];
  cells: Record<string, TopicCell[]>; // learnerId → topics
  scores: ScoreTable; // learnerId → topicId → %
  plans: PlanSummary[];
};

export const KIND_LABELS: Record<string, string> = {
  catch_up_pack: 'Catch-up pack (notes and homework)',
  re_teach: 'Re-teach in class',
  informal_task: 'Short informal task',
  study_partners: 'Study partners',
  materials: 'Extra learning materials',
  individual_support: 'Individual support',
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export async function loadInsights(today: string, classId?: string | null): Promise<InsightsData> {
  const classes = (await loadTeacherClasses(today)).map((c) => ({ id: c.id, name: c.name }));
  const chosen = classId && classes.some((c) => c.id === classId) ? classId : classes[0]?.id ?? null;
  if (!chosen) return { classes, classId: null, learners: [], topics: [], cells: {}, scores: {}, plans: [] };

  const [learners, mapRes, planRes] = await Promise.all([
    loadClassLearners(chosen),
    supabase.from('topic_map').select('learner_id, topic_id, percent, lessons_missed, gap').eq('class_id', chosen),
    supabase
      .from('remedy_plans')
      .select('id, status, started_on, follow_up_date, topics(name), remedy_learners(outcome)')
      .eq('class_id', chosen)
      .order('created_at', { ascending: false }),
  ]);
  if (mapRes.error) throw mapRes.error;
  if (planRes.error) throw planRes.error;

  const rows = (mapRes.data ?? []) as any[];
  const topicIds = [...new Set(rows.map((r) => r.topic_id))];
  const names = new Map<string, string>();
  if (topicIds.length) {
    const tRes = await supabase.from('topics').select('id, name').in('id', topicIds);
    if (tRes.error) throw tRes.error;
    for (const t of tRes.data ?? []) names.set(t.id, t.name);
  }

  const cells: Record<string, TopicCell[]> = {};
  const scores: ScoreTable = {};
  const byTopic = new Map<string, TopicCell[]>();
  for (const r of rows) {
    const cell: TopicCell = {
      topicId: r.topic_id,
      topicName: names.get(r.topic_id) ?? 'Topic',
      percent: Number(r.percent),
      lessonsMissed: Number(r.lessons_missed ?? 0),
      gap: r.gap,
    };
    (cells[r.learner_id] ??= []).push(cell);
    (scores[r.learner_id] ??= {})[r.topic_id] = cell.percent;
    if (!byTopic.has(r.topic_id)) byTopic.set(r.topic_id, []);
    byTopic.get(r.topic_id)!.push(cell);
  }
  for (const list of Object.values(cells)) list.sort((a, b) => a.percent - b.percent);

  const topics: TopicSummary[] = [...byTopic.entries()]
    .map(([topicId, list]) => ({
      topicId,
      topicName: names.get(topicId) ?? 'Topic',
      average: list.length ? round1(list.reduce((s, c) => s + c.percent, 0) / list.length) : null,
      assessed: list.length,
      focus: list.filter((c) => c.gap).length,
      missed: list.filter((c) => c.gap === 'missed_lessons').length,
      struggled: list.filter((c) => c.gap === 'struggled').length,
    }))
    .sort((a, b) => (a.average ?? 101) - (b.average ?? 101));

  const plans: PlanSummary[] = ((planRes.data ?? []) as any[]).map((p) => ({
    id: p.id,
    topicName: p.topics?.name ?? 'Topic',
    status: p.status,
    startedOn: p.started_on,
    followUp: p.follow_up_date,
    learners: (p.remedy_learners ?? []).length,
    improved: (p.remedy_learners ?? []).filter((l: any) => l.outcome === 'improved').length,
  }));

  return { classes, classId: chosen, learners, topics, cells, scores, plans };
}

// ---------- Plans ----------

export async function createPlan(input: {
  classId: string;
  topicId: string;
  learners: { learnerId: string; reason: 'missed_lessons' | 'struggled'; baseline: number | null }[];
  actions: string[];
  followUp: string | null;
  note: string;
  pairs: { helperId: string; learnerId: string; helperTopicId: string; returnTopicId: string | null }[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_remedy_plan', {
    p_class_id: input.classId,
    p_topic_id: input.topicId,
    p_learners: input.learners.map((l) => ({ learner_id: l.learnerId, reason: l.reason, baseline: l.baseline })),
    p_actions: input.actions,
    p_follow_up: input.followUp,
    p_note: input.note,
    p_pairs: input.pairs.map((p) => ({
      learner_a: p.helperId,
      learner_b: p.learnerId,
      a_helps_with: p.helperTopicId,
      b_helps_with: p.returnTopicId,
    })),
  });
  if (error) throw error;
  return data as string;
}

export type PlanLearner = {
  learnerId: string;
  name: string;
  reason: 'missed_lessons' | 'struggled' | 'both';
  before: number | null;
  after: number | null; // latest score on the topic since the plan started
  outcome: Outcome;
  suggested: Outcome;
};

export type PlanDetail = {
  id: string;
  classId: string;
  className: string;
  topicId: string;
  topicName: string;
  status: PlanSummary['status'];
  startedOn: string;
  followUp: string | null;
  note: string | null;
  actions: string[];
  learners: PlanLearner[];
  pairs: { helper: string; learner: string; helperTopic: string; returnTopic: string | null }[];
};

export async function loadPlan(planId: string): Promise<PlanDetail> {
  const { data: p, error } = await supabase
    .from('remedy_plans')
    .select(
      'id, class_id, topic_id, status, started_on, follow_up_date, note, classes(name), topics(name), remedy_actions(kind), remedy_learners(learner_id, reason, baseline_percent, outcome), study_pairs(learner_a, learner_b, a_helps_with, b_helps_with)'
    )
    .eq('id', planId)
    .maybeSingle();
  if (error) throw error;
  if (!p) throw new Error('Plan not found, or you don’t teach this class.');
  const plan = p as any;

  const learnerIds: string[] = (plan.remedy_learners ?? []).map((l: any) => l.learner_id);
  const pairIds: string[] = (plan.study_pairs ?? []).flatMap((s: any) => [s.learner_a, s.learner_b]);
  const allIds = [...new Set([...learnerIds, ...pairIds])];
  const topicIds = [...new Set((plan.study_pairs ?? []).flatMap((s: any) => [s.a_helps_with, s.b_helps_with]).filter(Boolean))] as string[];

  const [namesRes, afterRes, topicRes] = await Promise.all([
    allIds.length
      ? supabase.from('learners').select('id, first_name, last_name, preferred_name').in('id', allIds)
      : Promise.resolve({ data: [], error: null } as any),
    learnerIds.length
      ? supabase
          .from('learner_topic_assessment_scores')
          .select('learner_id, percent, assessment_date')
          .eq('class_id', plan.class_id)
          .eq('topic_id', plan.topic_id)
          .in('learner_id', learnerIds)
          .gte('assessment_date', plan.started_on)
          .order('assessment_date', { ascending: false })
      : Promise.resolve({ data: [], error: null } as any),
    topicIds.length
      ? supabase.from('topics').select('id, name').in('id', topicIds)
      : Promise.resolve({ data: [], error: null } as any),
  ]);
  for (const r of [namesRes, afterRes, topicRes]) if (r.error) throw r.error;

  const name = new Map<string, string>(
    ((namesRes.data ?? []) as any[]).map((l) => [l.id, `${l.preferred_name ?? l.first_name} ${l.last_name}`])
  );
  const topicName = new Map<string, string>(((topicRes.data ?? []) as any[]).map((t) => [t.id, t.name]));
  const latestAfter = new Map<string, number>();
  for (const r of (afterRes.data ?? []) as any[]) {
    if (!latestAfter.has(r.learner_id)) latestAfter.set(r.learner_id, Number(r.percent)); // newest first
  }

  return {
    id: plan.id,
    classId: plan.class_id,
    className: plan.classes?.name ?? '',
    topicId: plan.topic_id,
    topicName: plan.topics?.name ?? 'Topic',
    status: plan.status,
    startedOn: plan.started_on,
    followUp: plan.follow_up_date,
    note: plan.note,
    actions: (plan.remedy_actions ?? []).map((a: any) => a.kind),
    learners: (plan.remedy_learners ?? [])
      .map((l: any) => {
        const before = l.baseline_percent === null ? null : Number(l.baseline_percent);
        const after = latestAfter.get(l.learner_id) ?? null;
        return {
          learnerId: l.learner_id,
          name: name.get(l.learner_id) ?? 'Learner',
          reason: l.reason,
          before,
          after,
          outcome: l.outcome,
          suggested: suggestOutcome(before, after),
        };
      })
      .sort((a: PlanLearner, b: PlanLearner) => a.name.localeCompare(b.name)),
    pairs: (plan.study_pairs ?? []).map((s: any) => ({
      helper: name.get(s.learner_a) ?? 'Learner',
      learner: name.get(s.learner_b) ?? 'Learner',
      helperTopic: plan.topics?.name ?? 'the topic',
      returnTopic: s.b_helps_with ? topicName.get(s.b_helps_with) ?? null : null,
    })),
  };
}

/** Save each learner's outcome; optionally mark the plan as completed. */
export async function saveOutcomes(
  planId: string,
  outcomes: { learnerId: string; outcome: Outcome; after: number | null }[],
  complete: boolean
): Promise<void> {
  for (const o of outcomes) {
    const { error } = await supabase
      .from('remedy_learners')
      .update({ outcome: o.outcome, outcome_percent: o.after })
      .eq('plan_id', planId)
      .eq('learner_id', o.learnerId);
    if (error) throw error;
  }
  if (complete) {
    const { error } = await supabase
      .from('remedy_plans')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', planId);
    if (error) throw error;
  }
}
