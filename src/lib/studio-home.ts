// Studio command centre: loads everything the overview, analysis and reports need.
// Calculations are in overview.ts (tested).
import { loadInsights, type TopicCell, type TopicSummary } from './insights';
import {
  classStatus,
  isComplete,
  learnerTrends,
  pipeline,
  reportsToComplete,
  termAverage,
  termStart,
  weakestTopic,
  type PipelineItem,
  type Stage,
  type WeakTopic,
  type ClassStatus,
  type LearnerTrend,
  type OvAssessment,
  type OvMark,
} from './overview';
import { loadClassLearners, loadTeacherClasses } from './register';
import { supabase } from './supabase';

export type StudioClass = {
  id: string;
  name: string;
  learners: number;
  assessments: OvAssessment[]; // this term, newest first
  latestAverage: number | null;
  termAverage: number | null;
  previousTermAverage: number | null;
  atRisk: number; // below pass, slipping or missing assessments
  focusLearners: number;
  followUp: number;
  status: ClassStatus;
};

export type NeedsNow = {
  assessmentId: string;
  taskId: string;
  title: string;
  className: string;
  type: string;
  date: string;
  totalMarks: number;
  captured: number;
  enrolled: number;
  otherClasses: number; // other classes still to capture for this assessment
};

export type ContinueItem = {
  assessmentId: string;
  title: string;
  totalMarks: number;
  classNames: string[];
  missing: number; // learners still without a mark
};

export type StudioHome = {
  termStart: string;
  termNumber: number | null;
  week: number | null;
  classes: StudioClass[];
  assessmentsThisTerm: number;
  followUp: number; // distinct learners to follow up
  reportsTodo: OvAssessment[];
  continueItems: ContinueItem[];
  needsNow: NeedsNow | null;
  pipeline: { counts: Record<Stage, number>; items: (PipelineItem & { sub: string })[] };
  weakTopic: (WeakTopic & { topicName: string; className: string }) | null;
  activePlans: number;
};

type Base = {
  start: string;
  classes: { id: string; name: string }[];
  learnersByClass: Map<string, { id: string; name: string }[]>;
  assessments: OvAssessment[]; // all classes, this term
  marks: OvMark[];
  focusByClass: Map<string, Set<string>>;
  reported: { classId: string; assessmentId: string | null; kind: string }[];
  activePlans: number;
  termNumber: number | null;
  previous: OvAssessment[]; // before this term
  topicRows: { classId: string; learnerId: string; topicId: string; percent: number }[];
};

async function loadBase(today: string, onlyClassId?: string): Promise<Base> {
  let cq = supabase.from('classes').select('id, name, atp_plans(term, term_start)').order('name');
  if (onlyClassId) cq = cq.eq('id', onlyClassId);
  const cRes = await cq;
  if (cRes.error) throw cRes.error;
  const classRows = (cRes.data ?? []) as any[];
  const classes = classRows.map((c) => ({ id: c.id as string, name: c.name as string }));
  const start = termStart(today, classRows.map((c) => c.atp_plans?.term_start));
  const termNumber = (classRows.map((c) => c.atp_plans).find((p) => p?.term && p.term_start <= today)?.term as number) ?? null;
  const ids = classes.map((c) => c.id);
  if (!ids.length)
    return { start, classes, learnersByClass: new Map(), assessments: [], marks: [], focusByClass: new Map(), reported: [], activePlans: 0, termNumber, previous: [], topicRows: [] };

  const [enrolRes, resultsRes, aRes, focusRes, reportsRes, plansRes] = await Promise.all([
    supabase.from('class_enrolments').select('class_id, learners(id, first_name, last_name, preferred_name, active)').in('class_id', ids).is('left_on', null),
    supabase
      .from('assessment_class_results')
      .select('task_id, assessment_id, class_id, enrolled, captured, average_percent')
      .in('class_id', ids),
    supabase.from('assessments').select('id, title, type, assessment_date, total_marks, pass_percent'),
    supabase.from('topic_map').select('class_id, learner_id, topic_id, percent, gap').in('class_id', ids),
    supabase.from('studio_reports').select('class_id, assessment_id, kind').in('class_id', ids),
    supabase.from('remedy_plans').select('id', { count: 'exact', head: true }).in('class_id', ids).in('status', ['planned', 'running']),
  ]);
  for (const r of [enrolRes, resultsRes, aRes, focusRes, plansRes]) if (r.error) throw r.error;
  const info = new Map(((aRes.data ?? []) as any[]).map((a) => [a.id, a]));

  const learnersByClass = new Map<string, { id: string; name: string }[]>();
  for (const e of (enrolRes.data ?? []) as any[]) {
    const l = e.learners;
    if (!l || !l.active) continue;
    const list = learnersByClass.get(e.class_id) ?? [];
    const last = l.last_name === '-' ? '' : l.last_name;
    list.push({ id: l.id, name: `${l.preferred_name ?? l.first_name} ${last}`.trim() });
    learnersByClass.set(e.class_id, list);
  }
  for (const list of learnersByClass.values()) list.sort((a, b) => a.name.localeCompare(b.name));

  const allAssessments: OvAssessment[] = ((resultsRes.data ?? []) as any[])
    .filter((r) => info.has(r.assessment_id))
    .map((r) => ({
      taskId: r.task_id,
      assessmentId: r.assessment_id,
      classId: r.class_id,
      title: info.get(r.assessment_id).title,
      type: info.get(r.assessment_id).type,
      date: info.get(r.assessment_id).assessment_date,
      totalMarks: Number(info.get(r.assessment_id).total_marks),
      passPercent: Number(info.get(r.assessment_id).pass_percent ?? 50),
      enrolled: Number(r.enrolled ?? 0),
      captured: Number(r.captured ?? 0),
      average: r.average_percent === null ? null : Number(r.average_percent),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const assessments = allAssessments.filter((a) => a.date >= start);
  const previous = allAssessments.filter((a) => a.date < start);

  let marks: OvMark[] = [];
  const taskIds = assessments.map((a) => a.taskId);
  if (taskIds.length) {
    const mRes = await supabase.from('task_results').select('task_id, learner_id, total_mark, is_absent').in('task_id', taskIds);
    if (mRes.error) throw mRes.error;
    const total = new Map(assessments.map((a) => [a.taskId, a.totalMarks]));
    marks = ((mRes.data ?? []) as any[]).map((m) => ({
      taskId: m.task_id,
      learnerId: m.learner_id,
      absent: m.is_absent,
      percent: m.total_mark === null ? null : (100 * Number(m.total_mark)) / (total.get(m.task_id) || 1),
    }));
  }

  const focusByClass = new Map<string, Set<string>>();
  for (const f of (focusRes.data ?? []) as any[]) {
    if (!f.gap) continue;
    if (!focusByClass.has(f.class_id)) focusByClass.set(f.class_id, new Set());
    focusByClass.get(f.class_id)!.add(f.learner_id);
  }

  return {
    start,
    classes,
    learnersByClass,
    assessments,
    marks,
    focusByClass,
    // If 010 hasn't been run yet, carry on without report tracking.
    reported: reportsRes.error ? [] : ((reportsRes.data ?? []) as any[]).map((r) => ({ classId: r.class_id, assessmentId: r.assessment_id, kind: r.kind })),
    activePlans: plansRes.count ?? 0,
    termNumber,
    previous,
    topicRows: ((focusRes.data ?? []) as any[])
      .filter((r) => r.percent !== null)
      .map((r) => ({ classId: r.class_id, learnerId: r.learner_id, topicId: r.topic_id, percent: Number(r.percent) })),
  };
}

export async function loadStudioHome(today: string): Promise<StudioHome> {
  const [b, drafts, weekRes] = await Promise.all([
    loadBase(today),
    // Papers need 011; without it the Studio still works.
    supabase.from('papers').select('id, title, updated_at, target_marks, grade, subjects(name), paper_questions(marks)').eq('status', 'draft').order('updated_at', { ascending: false }),
    loadTeacherClasses(today).catch(() => []),
  ]);
  const followUpIds = new Set<string>();
  const nameOf = (id: string) => b.classes.find((c) => c.id === id)?.name ?? '';

  const classes: StudioClass[] = b.classes.map((c) => {
    const assessments = b.assessments.filter((a) => a.classId === c.id);
    const learners = b.learnersByClass.get(c.id) ?? [];
    const trends = learnerTrends(learners, assessments, b.marks.filter((m) => assessments.some((a) => a.taskId === m.taskId)));
    const focus = b.focusByClass.get(c.id) ?? new Set<string>();
    const atRisk = trends.filter((t) => t.followUp);
    const follow = new Set([...atRisk.map((t) => t.learnerId), ...focus]);
    follow.forEach((id) => followUpIds.add(id));
    return {
      id: c.id,
      name: c.name,
      learners: learners.length,
      assessments,
      latestAverage: assessments.find((a) => a.average !== null)?.average ?? null,
      termAverage: termAverage(assessments),
      previousTermAverage: termAverage(b.previous.filter((a) => a.classId === c.id)),
      atRisk: atRisk.length,
      focusLearners: focus.size,
      followUp: follow.size,
      status: classStatus(assessments, focus.size),
    };
  });

  // Outstanding marks, grouped per assessment.
  const byAssessment = new Map<string, ContinueItem>();
  for (const a of b.assessments) {
    if (isComplete(a)) continue;
    const item = byAssessment.get(a.assessmentId) ?? { assessmentId: a.assessmentId, title: a.title, totalMarks: a.totalMarks, classNames: [], missing: 0 };
    item.classNames.push(nameOf(a.classId));
    item.missing += Math.max(a.enrolled - a.captured, 0);
    byAssessment.set(a.assessmentId, item);
  }

  // "Needs you now": the oldest class still waiting for marks.
  const open = b.assessments.filter((a) => !isComplete(a) && a.enrolled > 0).sort((x, y) => x.date.localeCompare(y.date));
  const first = open[0];
  const needsNow: NeedsNow | null = first
    ? {
        assessmentId: first.assessmentId,
        taskId: first.taskId,
        title: first.title,
        className: nameOf(first.classId),
        type: first.type,
        date: first.date,
        totalMarks: first.totalMarks,
        captured: first.captured,
        enrolled: first.enrolled,
        otherClasses: open.filter((a) => a.assessmentId === first.assessmentId && a.taskId !== first.taskId).length,
      }
    : null;

  const draftRows = drafts.error ? [] : ((drafts.data ?? []) as any[]);
  const pipe = pipeline(
    b.assessments,
    b.reported,
    draftRows.map((d) => ({ id: d.id, title: d.title, updatedAt: d.updated_at }))
  );
  const draftInfo = new Map(draftRows.map((d) => [d.id, d]));
  const short = (n: string) => n.replace('Mathematics', 'Maths').replace('Grade ', 'Gr ');
  const items = pipe.items.map((i) => {
    if (i.kind === 'paper') {
      const d = draftInfo.get(i.id);
      const set = (d?.paper_questions ?? []).reduce((n: number, q: any) => n + Number(q.marks), 0);
      return { ...i, sub: `${short(`Gr ${d?.grade} ${d?.subjects?.name ?? ''}`)} · ${set} of ${Number(d?.target_marks ?? 0)} marks set` };
    }
    const names = i.classIds.map((id) => short(nameOf(id))).join(', ');
    const sub = i.stage === 'marking' ? `${names} · ${i.captured} of ${i.enrolled} captured` : `${names}${i.average !== null ? ` · avg ${Math.round(i.average)}%` : ''}`;
    return { ...i, sub };
  });

  const wt = weakestTopic(b.topicRows);
  let weakTopic: StudioHome['weakTopic'] = null;
  if (wt) {
    const tRes = await supabase.from('topics').select('name').eq('id', wt.topicId).maybeSingle();
    weakTopic = { ...wt, topicName: (tRes.data as any)?.name ?? 'A topic', className: nameOf(wt.classId) };
  }

  return {
    termStart: b.start,
    termNumber: b.termNumber,
    week: (weekRes as { weekNumber: number | null }[]).find((c) => c.weekNumber)?.weekNumber ?? null,
    classes,
    assessmentsThisTerm: new Set(b.assessments.map((a) => a.assessmentId)).size,
    followUp: followUpIds.size,
    reportsTodo: reportsToComplete(b.assessments, b.reported),
    continueItems: [...byAssessment.values()],
    needsNow,
    pipeline: { counts: pipe.counts, items },
    weakTopic,
    activePlans: b.activePlans,
  };
}

// ---------- One class, in depth (Analysis and Reports) ----------------

export type ClassAnalysis = {
  classId: string;
  className: string;
  termStart: string;
  learners: { id: string; name: string }[];
  assessments: OvAssessment[]; // oldest → newest
  trends: LearnerTrend[];
  topics: TopicSummary[];
  cells: Record<string, TopicCell[]>;
  attendance: Record<string, { present: number; absent: number; late: number }>;
  status: ClassStatus;
  reported: { assessmentId: string | null; kind: string }[];
  termNumber: number | null;
  termAverage: number | null;
  previousTermAverage: number | null;
  attendancePercent: number | null; // present or late, this term
};

export async function loadClassAnalysis(classId: string, today: string): Promise<ClassAnalysis> {
  const [b, insights, learners, regRes] = await Promise.all([
    loadBase(today, classId),
    loadInsights(today, classId),
    loadClassLearners(classId),
    supabase.from('register_sessions').select('session_date, attendance_records(learner_id, status)').eq('class_id', classId),
  ]);
  if (regRes.error) throw regRes.error;
  const cls = b.classes[0];
  if (!cls) throw new Error('Class not found, or you are not a teacher of this class.');

  const assessments = [...b.assessments].sort((a, c) => a.date.localeCompare(c.date) || a.title.localeCompare(c.title));
  const list = learners.map((l) => ({ id: l.id, name: l.name }));

  const attendance: ClassAnalysis['attendance'] = {};
  for (const s of (regRes.data ?? []) as any[]) {
    if (s.session_date < b.start) continue;
    for (const r of s.attendance_records ?? []) {
      const a = (attendance[r.learner_id] ??= { present: 0, absent: 0, late: 0 });
      a[r.status as 'present' | 'absent' | 'late']++;
    }
  }

  return {
    classId,
    className: cls.name,
    termStart: b.start,
    learners: list,
    assessments,
    trends: learnerTrends(list, assessments, b.marks),
    topics: insights.topics,
    cells: insights.cells,
    attendance,
    status: classStatus(assessments, (b.focusByClass.get(classId) ?? new Set()).size),
    reported: b.reported.map((r) => ({ assessmentId: r.assessmentId, kind: r.kind })),
    termNumber: b.termNumber,
    termAverage: termAverage(assessments),
    previousTermAverage: termAverage(b.previous),
    attendancePercent: (() => {
      let here = 0;
      let all = 0;
      for (const a of Object.values(attendance)) {
        here += a.present + a.late;
        all += a.present + a.late + a.absent;
      }
      return all ? Math.round((100 * here) / all) : null;
    })(),
  };
}

/** Record that a report was made (for "reports to complete"). Never blocks the report itself. */
export async function recordReport(classId: string, kind: 'assessment' | 'learners' | 'term', assessmentId: string | null): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const { error } = await supabase.from('studio_reports').insert({ class_id: classId, kind, assessment_id: assessmentId, created_by: data.user?.id });
  if (error) console.warn('Could not record report', error.message);
}

// ---------- Analysis of Results (one assessment, one or all classes) ---

export type ResultsSource = {
  assessmentId: string;
  title: string;
  date: string;
  totalMarks: number;
  passPercent: number;
  subjectGrade: string; // "Mathematics Grade 9"
  termLabel: string | null; // "Term 4"
  classes: { taskId: string; classId: string; className: string; percents: number[]; absent: number }[];
};

export async function loadResultsSource(assessmentId: string): Promise<ResultsSource> {
  const [aRes, tRes] = await Promise.all([
    supabase.from('assessments').select('id, title, assessment_date, total_marks, pass_percent, grade, subjects(name)').eq('id', assessmentId).maybeSingle(),
    supabase.from('tasks').select('id, class_id, classes(name, atp_plans(term, term_start))').eq('assessment_id', assessmentId),
  ]);
  if (aRes.error) throw aRes.error;
  if (tRes.error) throw tRes.error;
  const a = aRes.data as any;
  if (!a) throw new Error('Assessment not found.');
  const tasks = ((tRes.data ?? []) as any[]).sort((x, y) => (x.classes?.name ?? '').localeCompare(y.classes?.name ?? ''));

  const ids = tasks.map((t) => t.id);
  const rRes = ids.length
    ? await supabase.from('task_results').select('task_id, total_mark, is_absent').in('task_id', ids)
    : ({ data: [], error: null } as any);
  if (rRes.error) throw rRes.error;

  const total = Number(a.total_marks) || 1;
  const plan = tasks.map((t) => t.classes?.atp_plans).find((p) => p?.term);
  const grade = a.grade === 0 ? 'Grade R' : `Grade ${a.grade}`;

  return {
    assessmentId,
    title: a.title,
    date: a.assessment_date,
    totalMarks: Number(a.total_marks),
    passPercent: Number(a.pass_percent ?? 50),
    subjectGrade: `${a.subjects?.name ?? ''} ${grade}`.trim(),
    termLabel: plan ? `Term ${plan.term}` : null,
    classes: tasks.map((t) => {
      const rows = ((rRes.data ?? []) as any[]).filter((r) => r.task_id === t.id);
      return {
        taskId: t.id,
        classId: t.class_id,
        className: t.classes?.name ?? '',
        percents: rows.filter((r) => !r.is_absent && r.total_mark !== null).map((r) => (100 * Number(r.total_mark)) / total),
        absent: rows.filter((r) => r.is_absent).length,
      };
    }),
  };
}

// ---------- Context for "Needs support" on the results screen ----------

export type SupportContext = {
  absences: Record<string, number>; // absences this term, per learner
  previous: Record<string, { percent: number; title: string }>; // previous assessment in the same class
  termLabel: string | null;
};

export async function loadSupportContext(assessmentId: string, date: string, classIds: string[], today: string): Promise<SupportContext> {
  if (!classIds.length) return { absences: {}, previous: {}, termLabel: null };
  const cRes = await supabase.from('classes').select('id, atp_plans(term, term_start)').in('id', classIds);
  if (cRes.error) throw cRes.error;
  const plans = ((cRes.data ?? []) as any[]).map((c) => c.atp_plans).filter(Boolean);
  const start = termStart(today, plans.map((p: any) => p.term_start));
  const termNo = plans.find((p: any) => p.term)?.term;

  const [regRes, tRes] = await Promise.all([
    supabase
      .from('register_sessions')
      .select('attendance_records!inner(learner_id, status)')
      .in('class_id', classIds)
      .gte('session_date', start)
      .eq('attendance_records.status', 'absent'),
    supabase.from('tasks').select('id, class_id, assessment_id, assessments!inner(title, assessment_date, total_marks)').in('class_id', classIds).neq('assessment_id', assessmentId),
  ]);
  if (regRes.error) throw regRes.error;
  if (tRes.error) throw tRes.error;

  const absences: Record<string, number> = {};
  for (const s of (regRes.data ?? []) as any[]) for (const a of s.attendance_records ?? []) absences[a.learner_id] = (absences[a.learner_id] ?? 0) + 1;

  // Latest earlier assessment per class.
  const prevTask = new Map<string, any>();
  for (const t of (tRes.data ?? []) as any[]) {
    const d = t.assessments?.assessment_date;
    if (!d || d > date) continue;
    const cur = prevTask.get(t.class_id);
    if (!cur || cur.assessments.assessment_date < d) prevTask.set(t.class_id, t);
  }
  const previous: SupportContext['previous'] = {};
  const tasks = [...prevTask.values()];
  if (tasks.length) {
    const rRes = await supabase.from('task_results').select('task_id, learner_id, total_mark, is_absent').in('task_id', tasks.map((t) => t.id));
    if (rRes.error) throw rRes.error;
    const byId = new Map(tasks.map((t) => [t.id, t]));
    for (const r of (rRes.data ?? []) as any[]) {
      if (r.is_absent || r.total_mark === null) continue;
      const t = byId.get(r.task_id);
      previous[r.learner_id] = { percent: (100 * Number(r.total_mark)) / (Number(t.assessments.total_marks) || 1), title: t.assessments.title };
    }
  }
  return { absences, previous, termLabel: termNo ? `Term ${termNo}` : null };
}
