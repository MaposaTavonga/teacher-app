import type { NewLearner } from './class-list';
import { addDays } from './dates';
import { loadClassLearners, loadTeacherClasses, type TeacherClass } from './register';
import { supabase } from './supabase';

const RECENT_DAYS = 14;

export type ClassSummary = TeacherClass & {
  learnerCount: number;
  registerTakenToday: boolean;
  absentToday: number;
};

export type ClassLearnerRow = {
  id: string;
  name: string;
  learnerNumber: string | null;
  missedRecently: number; // absences in the last 14 days
  lateRecently: number;
};

export type ClassDetail = {
  id: string;
  name: string;
  weekNumber: number | null;
  topicName: string | null;
  lessonsRecently: number; // registers taken in the last 14 days
  learners: ClassLearnerRow[];
};

export type AttendanceEntry = {
  date: string;
  period: number | null;
  status: 'present' | 'absent' | 'late';
  topic: string | null;
  className: string;
};

export type LearnerProfile = {
  id: string;
  name: string;
  learnerNumber: string | null;
  classNames: string[];
  present: number;
  absent: number;
  late: number;
  missedTopics: string[];
  recent: AttendanceEntry[]; // absences and lates, newest first
  results: { title: string; date: string; mark: number | null; total: number; absent: boolean }[];
};

/** All the teacher's classes with learner counts and today's register status. */
export async function loadClassSummaries(today: string): Promise<ClassSummary[]> {
  const [classes, enrolRes, todayRes] = await Promise.all([
    loadTeacherClasses(today),
    supabase.from('class_enrolments').select('class_id').is('left_on', null),
    supabase
      .from('register_sessions')
      .select('class_id, attendance_records(learner_id, status)')
      .eq('session_date', today),
  ]);
  if (enrolRes.error) throw enrolRes.error;
  if (todayRes.error) throw todayRes.error;

  const counts = new Map<string, number>();
  for (const r of enrolRes.data ?? []) counts.set(r.class_id, (counts.get(r.class_id) ?? 0) + 1);

  const taken = new Set<string>();
  const absent = new Map<string, Set<string>>();
  for (const s of (todayRes.data ?? []) as any[]) {
    taken.add(s.class_id);
    for (const r of s.attendance_records ?? []) {
      if (r.status !== 'absent') continue;
      if (!absent.has(s.class_id)) absent.set(s.class_id, new Set());
      absent.get(s.class_id)!.add(r.learner_id);
    }
  }

  return classes.map((c) => ({
    ...c,
    learnerCount: counts.get(c.id) ?? 0,
    registerTakenToday: taken.has(c.id),
    absentToday: absent.get(c.id)?.size ?? 0,
  }));
}

/** One class: its learners and their attendance over the last two weeks. */
export async function loadClassDetail(classId: string, today: string): Promise<ClassDetail> {
  const since = addDays(today, -RECENT_DAYS);
  const [classes, learners, sessionsRes] = await Promise.all([
    loadTeacherClasses(today),
    loadClassLearners(classId),
    supabase
      .from('register_sessions')
      .select('id, attendance_records(learner_id, status)')
      .eq('class_id', classId)
      .gte('session_date', since)
      .lte('session_date', today),
  ]);
  if (sessionsRes.error) throw sessionsRes.error;

  const cls = classes.find((c) => c.id === classId);
  if (!cls) throw new Error('Class not found, or you are not a teacher of this class.');

  const missed = new Map<string, number>();
  const late = new Map<string, number>();
  for (const s of (sessionsRes.data ?? []) as any[]) {
    for (const r of s.attendance_records ?? []) {
      if (r.status === 'absent') missed.set(r.learner_id, (missed.get(r.learner_id) ?? 0) + 1);
      if (r.status === 'late') late.set(r.learner_id, (late.get(r.learner_id) ?? 0) + 1);
    }
  }

  return {
    id: cls.id,
    name: cls.name,
    weekNumber: cls.weekNumber,
    topicName: cls.topics[0]?.name ?? null,
    lessonsRecently: (sessionsRes.data ?? []).length,
    learners: learners.map((l) => ({
      ...l,
      missedRecently: missed.get(l.id) ?? 0,
      lateRecently: late.get(l.id) ?? 0,
    })),
  };
}

/** One learner: attendance this year, topics missed, and marks (once captured). */
export async function loadLearnerProfile(learnerId: string): Promise<LearnerProfile> {
  const [learnerRes, enrolRes, attendanceRes, resultsRes] = await Promise.all([
    supabase.from('learners').select('id, first_name, last_name, preferred_name, learner_number').eq('id', learnerId).maybeSingle(),
    supabase.from('class_enrolments').select('classes(name)').eq('learner_id', learnerId).is('left_on', null),
    supabase
      .from('attendance_records')
      .select('status, register_sessions!inner(session_date, period, topics(name), classes(name))')
      .eq('learner_id', learnerId),
    supabase
      .from('task_results')
      .select('total_mark, is_absent, tasks(title, task_date, total_marks)')
      .eq('learner_id', learnerId),
  ]);
  for (const res of [learnerRes, enrolRes, attendanceRes, resultsRes]) {
    if (res.error) throw res.error;
  }
  const l = learnerRes.data as any;
  if (!l) throw new Error('Learner not found, or you do not teach this learner.');

  let present = 0;
  let absent = 0;
  let late = 0;
  const missedTopics: string[] = [];
  const entries: AttendanceEntry[] = [];
  for (const r of (attendanceRes.data ?? []) as any[]) {
    const s = r.register_sessions;
    if (r.status === 'present') present++;
    if (r.status === 'absent') absent++;
    if (r.status === 'late') late++;
    const topic = s?.topics?.name ?? null;
    if (r.status === 'absent' && topic && !missedTopics.includes(topic)) missedTopics.push(topic);
    if (r.status !== 'present') {
      entries.push({ date: s.session_date, period: s.period, status: r.status, topic, className: s.classes?.name ?? '' });
    }
  }
  entries.sort((a, b) => b.date.localeCompare(a.date) || (b.period ?? 0) - (a.period ?? 0));

  const results = ((resultsRes.data ?? []) as any[])
    .filter((r) => r.tasks)
    .map((r) => ({
      title: r.tasks.title,
      date: r.tasks.task_date,
      mark: r.total_mark,
      total: r.tasks.total_marks,
      absent: r.is_absent,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    id: l.id,
    name: `${l.preferred_name ?? l.first_name} ${l.last_name}`,
    learnerNumber: l.learner_number,
    classNames: ((enrolRes.data ?? []) as any[]).map((e) => e.classes?.name).filter(Boolean),
    present,
    absent,
    late,
    missedTopics,
    recent: entries.slice(0, 10),
    results,
  };
}

// ---------- Teachers manage their own classes ---------------------------


const toRpc = (learners: NewLearner[]) =>
  learners.map((l) => ({ first_name: l.firstName, last_name: l.lastName, learner_number: l.learnerNumber }));

export async function loadSubjects(): Promise<string[]> {
  const { data, error } = await supabase.from('subjects').select('name').order('name');
  if (error) throw error;
  return (data ?? []).map((s) => s.name);
}

export async function createClass(input: {
  schoolId: string;
  subject: string;
  grade: number;
  name: string;
  learners: NewLearner[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_teacher_class', {
    p_school_id: input.schoolId,
    p_subject_name: input.subject,
    p_grade: input.grade,
    p_name: input.name,
    p_learners: toRpc(input.learners),
  });
  if (error) throw error;
  return data as string;
}

export async function addLearners(classId: string, learners: NewLearner[]): Promise<number> {
  const { data, error } = await supabase.rpc('add_class_learners', { p_class_id: classId, p_learners: toRpc(learners) });
  if (error) throw error;
  return data as number;
}

export async function removeLearner(classId: string, learnerId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_class_learner', { p_class_id: classId, p_learner_id: learnerId });
  if (error) throw error;
}

export async function renameClass(classId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc('rename_class', { p_class_id: classId, p_name: name });
  if (error) throw error;
}
