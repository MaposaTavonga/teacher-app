// Assessment Studio: reading and writing assessments, questions and marks.
// Calculations live in analysis.ts; Excel in excel.ts; files in files.ts.
import { analyse, type AnalysisClass, type AnalysisInput, type AnalysisResult } from './analysis';
import type { MarkEntry } from './excel';
import type { AssessmentFile } from './files';
import { loadClassLearners, loadTeacherClasses, type ClassLearner } from './register';
import { supabase } from './supabase';

export type TaskType = 'informal' | 'test' | 'assignment' | 'exam' | 'investigation' | 'project';

export const TASK_TYPES: { value: TaskType; label: string }[] = [
  { value: 'informal', label: 'Classwork' },
  { value: 'test', label: 'Test' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'exam', label: 'Exam' },
  { value: 'investigation', label: 'Investigation' },
  { value: 'project', label: 'Project' },
];

export function typeLabel(t: string): string {
  return TASK_TYPES.find((x) => x.value === t)?.label ?? t;
}

export type Topic = { id: string; name: string; subjectId: string; grade: number };

export type ClassOption = {
  id: string;
  name: string;
  grade: number;
  subjectId: string;
  subjectName: string;
  weekTopic: { id: string; name: string } | null;
};

export type ClassProgress = {
  taskId: string;
  classId: string;
  className: string;
  enrolled: number;
  captured: number;
};

export type AssessmentSummary = {
  id: string;
  title: string;
  type: TaskType;
  date: string;
  totalMarks: number;
  classes: ClassProgress[];
};

export type Question = {
  id: string;
  label: string;
  position: number;
  maxMarks: number;
  topicId: string | null;
  topicName: string | null;
};

export type Workspace = {
  id: string;
  title: string;
  type: TaskType;
  date: string;
  totalMarks: number;
  passPercent: number;
  questions: Question[];
  classes: ClassProgress[];
  files: AssessmentFile[];
};

export type NewQuestion = { label: string; maxMarks: number; topicId: string | null };

// ---------- List ----------

export async function listAssessments(): Promise<AssessmentSummary[]> {
  const [aRes, rRes] = await Promise.all([
    supabase
      .from('assessments')
      .select('id, title, type, assessment_date, total_marks, tasks(id, class_id, classes(name))')
      .order('assessment_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('assessment_class_results').select('task_id, enrolled, captured'),
  ]);
  if (aRes.error) throw aRes.error;
  if (rRes.error) throw rRes.error;
  const progress = new Map((rRes.data ?? []).map((r: any) => [r.task_id, r]));

  return (aRes.data ?? []).map((a: any) => ({
    id: a.id,
    title: a.title,
    type: a.type,
    date: a.assessment_date,
    totalMarks: Number(a.total_marks),
    classes: (a.tasks ?? [])
      .map((t: any) => ({
        taskId: t.id,
        classId: t.class_id,
        className: t.classes?.name ?? '',
        enrolled: Number(progress.get(t.id)?.enrolled ?? 0),
        captured: Number(progress.get(t.id)?.captured ?? 0),
      }))
      .sort((x: ClassProgress, y: ClassProgress) => x.className.localeCompare(y.className)),
  }));
}

// ---------- Create ----------

/** The teacher's classes (with this week's ATP topic) and the CAPS topics for them. */
export async function loadCreateOptions(today: string): Promise<{ classes: ClassOption[]; topics: Topic[] }> {
  const [cRes, withTopics] = await Promise.all([
    supabase.from('classes').select('id, name, grade, subject_id, subjects(name)').order('name'),
    loadTeacherClasses(today),
  ]);
  if (cRes.error) throw cRes.error;
  const week = new Map(withTopics.map((c) => [c.id, c.topics[0] ?? null]));

  const classes: ClassOption[] = (cRes.data ?? []).map((c: any) => ({
    id: c.id,
    name: c.name,
    grade: c.grade,
    subjectId: c.subject_id,
    subjectName: c.subjects?.name ?? '',
    weekTopic: week.get(c.id) ?? null,
  }));

  const subjectIds = [...new Set(classes.map((c) => c.subjectId))];
  let topics: Topic[] = [];
  if (subjectIds.length) {
    const tRes = await supabase.from('topics').select('id, name, subject_id, grade').in('subject_id', subjectIds).order('name');
    if (tRes.error) throw tRes.error;
    topics = (tRes.data ?? []).map((t: any) => ({ id: t.id, name: t.name, subjectId: t.subject_id, grade: t.grade }));
  }
  return { classes, topics };
}

export async function createAssessment(input: {
  title: string;
  type: TaskType;
  date: string;
  totalMarks: number;
  passPercent: number;
  classIds: string[];
  questions: NewQuestion[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_assessment', {
    p_title: input.title,
    p_type: input.type,
    p_date: input.date,
    p_total: input.totalMarks,
    p_pass: input.passPercent,
    p_class_ids: input.classIds,
    p_questions: input.questions.map((q) => ({ label: q.label, max_marks: q.maxMarks, topic_id: q.topicId })),
  });
  if (error) throw error;
  return data as string;
}

export async function deleteAssessment(id: string): Promise<void> {
  const { error } = await supabase.from('assessments').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Workspace ----------

export async function loadWorkspace(id: string): Promise<Workspace> {
  const [aRes, qRes, tRes, rRes, fRes] = await Promise.all([
    supabase.from('assessments').select('id, title, type, assessment_date, total_marks, pass_percent').eq('id', id).maybeSingle(),
    supabase.from('assessment_questions').select('id, label, position, max_marks, topic_id, topics(name)').eq('assessment_id', id).order('position'),
    supabase.from('tasks').select('id, class_id, classes(name)').eq('assessment_id', id),
    supabase.from('assessment_class_results').select('task_id, enrolled, captured').eq('assessment_id', id),
    supabase.from('assessment_files').select('id, kind, file_name, storage_path').eq('assessment_id', id).order('created_at'),
  ]);
  for (const r of [aRes, qRes, tRes, rRes, fRes]) if (r.error) throw r.error;
  const a = aRes.data as any;
  if (!a) throw new Error('Assessment not found, or you don’t teach any of its classes.');
  const progress = new Map((rRes.data ?? []).map((r: any) => [r.task_id, r]));

  return {
    id: a.id,
    title: a.title,
    type: a.type,
    date: a.assessment_date,
    totalMarks: Number(a.total_marks),
    passPercent: Number(a.pass_percent),
    questions: (qRes.data ?? []).map((q: any) => ({
      id: q.id,
      label: q.label,
      position: q.position,
      maxMarks: Number(q.max_marks),
      topicId: q.topic_id,
      topicName: q.topics?.name ?? null,
    })),
    classes: (tRes.data ?? [])
      .map((t: any) => ({
        taskId: t.id,
        classId: t.class_id,
        className: t.classes?.name ?? '',
        enrolled: Number(progress.get(t.id)?.enrolled ?? 0),
        captured: Number(progress.get(t.id)?.captured ?? 0),
      }))
      .sort((x: ClassProgress, y: ClassProgress) => x.className.localeCompare(y.className)),
    files: (fRes.data ?? []).map((f: any) => ({ id: f.id, kind: f.kind, fileName: f.file_name, storagePath: f.storage_path })),
  };
}

// ---------- Capture ----------

export type CaptureData = {
  workspace: Workspace;
  cls: ClassProgress;
  learners: ClassLearner[];
  existing: Record<string, { total: number | null; absent: boolean; questions: Record<string, number> }>;
};

/** Everything needed to capture or upload marks for one class. */
export async function loadCaptureData(assessmentId: string, taskId: string): Promise<CaptureData> {
  const workspace = await loadWorkspace(assessmentId);
  const cls = workspace.classes.find((c) => c.taskId === taskId);
  if (!cls) throw new Error('That class isn’t part of this assessment.');

  const [learners, rRes, mRes] = await Promise.all([
    loadClassLearners(cls.classId),
    supabase.from('task_results').select('learner_id, total_mark, is_absent').eq('task_id', taskId),
    supabase.from('learner_question_marks').select('learner_id, question_id, mark').eq('task_id', taskId),
  ]);
  if (rRes.error) throw rRes.error;
  if (mRes.error) throw mRes.error;

  const existing: CaptureData['existing'] = {};
  for (const r of rRes.data ?? []) {
    existing[r.learner_id] = { total: r.total_mark === null ? null : Number(r.total_mark), absent: r.is_absent, questions: {} };
  }
  for (const m of mRes.data ?? []) {
    existing[m.learner_id] ??= { total: null, absent: false, questions: {} };
    existing[m.learner_id].questions[m.question_id] = Number(m.mark);
  }
  return { workspace, cls, learners, existing };
}

/** Save marks for one class in a single transaction (all or nothing). */
export async function saveMarks(taskId: string, entries: MarkEntry[]): Promise<{ enrolled: number; captured: number }> {
  const { data, error } = await supabase.rpc('save_class_marks', {
    p_task_id: taskId,
    p_entries: entries.map((e) => ({
      learner_id: e.learnerId,
      absent: e.absent,
      total: e.total,
      questions: e.questions,
    })),
  });
  if (error) throw error;
  return data as { enrolled: number; captured: number };
}

// ---------- Results ----------

export type ResultsData = { workspace: Workspace; input: AnalysisInput; analysis: AnalysisResult };

export async function loadResults(assessmentId: string): Promise<ResultsData> {
  const workspace = await loadWorkspace(assessmentId);
  const taskIds = workspace.classes.map((c) => c.taskId);
  const classIds = workspace.classes.map((c) => c.classId);
  const topicIds = [...new Set(workspace.questions.map((q) => q.topicId).filter((t): t is string => !!t))];

  const [learnersByClass, rRes, mRes, absRes] = await Promise.all([
    Promise.all(workspace.classes.map((c) => loadClassLearners(c.classId))),
    taskIds.length
      ? supabase.from('task_results').select('task_id, learner_id, total_mark, is_absent').in('task_id', taskIds)
      : Promise.resolve({ data: [], error: null } as any),
    taskIds.length
      ? supabase.from('learner_question_marks').select('task_id, learner_id, question_id, mark').in('task_id', taskIds)
      : Promise.resolve({ data: [], error: null } as any),
    // Lessons on this assessment's topics that learners missed, up to the assessment date.
    topicIds.length
      ? supabase
          .from('register_sessions')
          .select('class_id, attendance_records!inner(learner_id, status)')
          .in('class_id', classIds)
          .in('topic_id', topicIds)
          .lte('session_date', workspace.date)
          .eq('attendance_records.status', 'absent')
      : Promise.resolve({ data: [], error: null } as any),
  ]);
  for (const r of [rRes, mRes, absRes]) if (r.error) throw r.error;

  const classes: AnalysisClass[] = workspace.classes.map((c, i) => {
    const results: AnalysisClass['results'] = {};
    for (const r of (rRes.data ?? []) as any[]) {
      if (r.task_id !== c.taskId) continue;
      results[r.learner_id] = { total: r.total_mark === null ? null : Number(r.total_mark), absent: r.is_absent };
    }
    const questionMarks: AnalysisClass['questionMarks'] = {};
    for (const m of (mRes.data ?? []) as any[]) {
      if (m.task_id !== c.taskId) continue;
      (questionMarks[m.learner_id] ??= {})[m.question_id] = Number(m.mark);
    }
    const missedLessons: Record<string, number> = {};
    for (const s of (absRes.data ?? []) as any[]) {
      if (s.class_id !== c.classId) continue;
      for (const a of s.attendance_records ?? []) missedLessons[a.learner_id] = (missedLessons[a.learner_id] ?? 0) + 1;
    }
    return {
      taskId: c.taskId,
      className: c.className,
      learners: learnersByClass[i].map((l) => ({ id: l.id, name: l.name })),
      results,
      questionMarks,
      missedLessons,
    };
  });

  const input: AnalysisInput = {
    totalMarks: workspace.totalMarks,
    passPercent: workspace.passPercent,
    questions: workspace.questions.map((q) => ({ id: q.id, label: q.label, maxMarks: q.maxMarks, topicName: q.topicName })),
    classes,
  };
  return { workspace, input, analysis: analyse(input) };
}
