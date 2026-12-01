// Paper builder: drafts, sections, questions, memo, bank and publishing.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { prettyDate } from './dates';
import { memoHtml, paperHtml, type PrintPaper } from './paper-html';
import { levelsFor, numberQuestions, sectionLetter, type LevelInfo, type PaperQ } from './paper-rules';
import type { TaskType } from './studio';
import { supabase } from './supabase';

export type PaperSummary = {
  id: string;
  title: string;
  subjectGrade: string;
  status: 'draft' | 'published';
  targetMarks: number;
  allocated: number;
  questions: number;
  updatedAt: string;
  assessmentId: string | null;
};

export type PaperSection = { id: string; position: number; title: string };
export type PaperQuestion = PaperQ & { text: string; memo: string | null; topicName: string | null };
export type TopicOption = { id: string; name: string };

export type PaperDetail = {
  id: string;
  title: string;
  type: TaskType;
  status: 'draft' | 'published';
  assessmentId: string | null;
  subjectId: string;
  subjectName: string;
  grade: number;
  subjectGrade: string;
  targetMarks: number;
  durationMinutes: number | null;
  date: string | null;
  instructions: string | null;
  classIds: string[];
  updatedAt: string;
  sections: PaperSection[];
  questions: PaperQuestion[];
  numbers: Map<string, string>;
  topics: TopicOption[];
  levels: LevelInfo[];
  classOptions: { id: string; name: string }[]; // the teacher's classes for this subject and grade
};

const gradeLabel = (g: number) => (g === 0 ? 'Grade R' : `Grade ${g}`);

export async function listPapers(): Promise<PaperSummary[]> {
  const { data, error } = await supabase
    .from('papers')
    .select('id, title, status, target_marks, updated_at, assessment_id, grade, subjects(name), paper_questions(marks)')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as any[]).map((p) => ({
    id: p.id,
    title: p.title,
    subjectGrade: `${p.subjects?.name ?? ''} ${gradeLabel(p.grade)}`.trim(),
    status: p.status,
    targetMarks: Number(p.target_marks),
    allocated: (p.paper_questions ?? []).reduce((n: number, q: any) => n + Number(q.marks), 0),
    questions: (p.paper_questions ?? []).length,
    updatedAt: p.updated_at,
    assessmentId: p.assessment_id,
  }));
}

export async function createPaper(input: {
  classIds: string[];
  title: string;
  type: TaskType;
  targetMarks: number;
  durationMinutes: number | null;
  date: string | null;
}): Promise<string> {
  if (!input.classIds.length) throw new Error('Choose at least one class.');
  const cRes = await supabase.from('classes').select('id, school_id, subject_id, grade').in('id', input.classIds);
  if (cRes.error) throw cRes.error;
  const cls = (cRes.data ?? []) as any[];
  if (!cls.length) throw new Error('Class not found.');
  if (cls.some((c) => c.subject_id !== cls[0].subject_id || c.grade !== cls[0].grade)) throw new Error('All classes must be the same subject and grade.');

  const { data, error } = await supabase
    .from('papers')
    .insert({
      school_id: cls[0].school_id,
      subject_id: cls[0].subject_id,
      grade: cls[0].grade,
      title: input.title.trim(),
      type: input.type,
      target_marks: input.targetMarks,
      duration_minutes: input.durationMinutes,
      paper_date: input.date,
      class_ids: input.classIds,
    })
    .select('id')
    .single();
  if (error) throw error;
  const s = await supabase.from('paper_sections').insert({ paper_id: data.id, position: 1, title: '' });
  if (s.error) throw s.error;
  return data.id as string;
}

export async function loadPaper(id: string): Promise<PaperDetail> {
  const [pRes, sRes, qRes] = await Promise.all([
    supabase
      .from('papers')
      .select('id, title, type, status, assessment_id, subject_id, grade, target_marks, duration_minutes, paper_date, instructions, class_ids, updated_at, subjects(name)')
      .eq('id', id)
      .maybeSingle(),
    supabase.from('paper_sections').select('id, position, title').eq('paper_id', id).order('position'),
    supabase.from('paper_questions').select('id, section_id, position, text, marks, cognitive_level, topic_id, memo, topics(name)').eq('paper_id', id).order('position'),
  ]);
  for (const r of [pRes, sRes, qRes]) if (r.error) throw r.error;
  const p = pRes.data as any;
  if (!p) throw new Error('Paper not found.');

  const [tRes, cRes] = await Promise.all([
    supabase.from('topics').select('id, name').eq('subject_id', p.subject_id).eq('grade', p.grade).order('name'),
    supabase.from('classes').select('id, name').eq('subject_id', p.subject_id).eq('grade', p.grade).order('name'),
  ]);
  if (tRes.error) throw tRes.error;
  if (cRes.error) throw cRes.error;

  const sections = ((sRes.data ?? []) as any[]).map((s) => ({ id: s.id, position: s.position, title: s.title ?? '' }));
  const questions: PaperQuestion[] = ((qRes.data ?? []) as any[]).map((q) => ({
    id: q.id,
    sectionId: q.section_id,
    position: q.position,
    text: q.text,
    marks: Number(q.marks),
    level: q.cognitive_level,
    topicId: q.topic_id,
    topicName: q.topics?.name ?? null,
    memo: q.memo,
  }));
  const subjectName = p.subjects?.name ?? '';

  return {
    id: p.id,
    title: p.title,
    type: p.type,
    status: p.status,
    assessmentId: p.assessment_id,
    subjectId: p.subject_id,
    subjectName,
    grade: p.grade,
    subjectGrade: `${subjectName} ${gradeLabel(p.grade)}`.trim(),
    targetMarks: Number(p.target_marks),
    durationMinutes: p.duration_minutes,
    date: p.paper_date,
    instructions: p.instructions,
    classIds: p.class_ids ?? [],
    updatedAt: p.updated_at,
    sections,
    questions,
    numbers: numberQuestions(sections, questions),
    topics: ((tRes.data ?? []) as any[]).map((t) => ({ id: t.id, name: t.name })),
    levels: levelsFor(subjectName, p.grade),
    classOptions: ((cRes.data ?? []) as any[]).map((c) => ({ id: c.id, name: c.name })),
  };
}

export async function updatePaper(
  id: string,
  patch: Partial<{ title: string; targetMarks: number; durationMinutes: number | null; date: string | null; instructions: string | null; type: TaskType }>
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.targetMarks !== undefined) row.target_marks = patch.targetMarks;
  if (patch.durationMinutes !== undefined) row.duration_minutes = patch.durationMinutes;
  if (patch.date !== undefined) row.paper_date = patch.date;
  if (patch.instructions !== undefined) row.instructions = patch.instructions?.trim() || null;
  if (patch.type !== undefined) row.type = patch.type;
  row.updated_at = new Date().toISOString();
  const { error } = await supabase.from('papers').update(row).eq('id', id);
  if (error) throw error;
}

export async function deletePaper(id: string): Promise<void> {
  const { error } = await supabase.from('papers').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Sections ----------------------------------------------------

export async function addSection(paper: PaperDetail, title = ''): Promise<string> {
  const position = Math.max(0, ...paper.sections.map((s) => s.position)) + 1;
  const { data, error } = await supabase.from('paper_sections').insert({ paper_id: paper.id, position, title }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

export async function renameSection(sectionId: string, title: string): Promise<void> {
  const { error } = await supabase.from('paper_sections').update({ title: title.trim() }).eq('id', sectionId);
  if (error) throw error;
}

export async function deleteSection(sectionId: string): Promise<void> {
  const { error } = await supabase.from('paper_sections').delete().eq('id', sectionId);
  if (error) throw error;
}

// ---------- Questions ---------------------------------------------------

export type QuestionInput = { text: string; marks: number; level: number | null; topicId: string | null; memo: string | null };

export async function saveQuestion(paper: PaperDetail, sectionId: string, input: QuestionInput, questionId?: string): Promise<void> {
  const row = {
    text: input.text.trim(),
    marks: input.marks,
    cognitive_level: input.level,
    topic_id: input.topicId,
    memo: input.memo?.trim() || null,
  };
  if (!row.text) throw new Error('Write the question.');
  if (!(row.marks > 0)) throw new Error('Give the question its marks.');
  if (questionId) {
    const { error } = await supabase.from('paper_questions').update({ ...row, section_id: sectionId }).eq('id', questionId);
    if (error) throw error;
    return;
  }
  const position = Math.max(0, ...paper.questions.filter((q) => q.sectionId === sectionId).map((q) => q.position)) + 1;
  const { error } = await supabase.from('paper_questions').insert({ ...row, paper_id: paper.id, section_id: sectionId, position });
  if (error) throw error;
}

export async function deleteQuestion(questionId: string): Promise<void> {
  const { error } = await supabase.from('paper_questions').delete().eq('id', questionId);
  if (error) throw error;
}

/** Move a question up or down within its section. */
export async function moveQuestion(paper: PaperDetail, questionId: string, dir: -1 | 1): Promise<void> {
  const q = paper.questions.find((x) => x.id === questionId);
  if (!q) return;
  const list = paper.questions.filter((x) => x.sectionId === q.sectionId).sort((a, b) => a.position - b.position);
  const i = list.findIndex((x) => x.id === questionId);
  const other = list[i + dir];
  if (!other) return;
  const a = await supabase.from('paper_questions').update({ position: other.position }).eq('id', q.id);
  if (a.error) throw a.error;
  const b = await supabase.from('paper_questions').update({ position: q.position }).eq('id', other.id);
  if (b.error) throw b.error;
}

// ---------- Question bank -----------------------------------------------

export type BankQuestion = {
  id: string;
  text: string;
  marks: number;
  level: number | null;
  topicId: string | null;
  topicName: string | null;
  memo: string | null;
  paperTitle: string;
  paperId: string;
};

export async function loadBank(subjectId: string, grade: number): Promise<BankQuestion[]> {
  const { data, error } = await supabase
    .from('question_bank')
    .select('id, text, marks, cognitive_level, topic_id, topic_name, memo, paper_title, paper_id, created_at')
    .eq('subject_id', subjectId)
    .eq('grade', grade)
    .order('created_at', { ascending: false });
  if (error) throw error;
  // The same question copied into several papers appears once.
  const seen = new Set<string>();
  return ((data ?? []) as any[])
    .filter((q) => {
      const key = `${q.text.trim().toLowerCase()}|${q.marks}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((q) => ({
      id: q.id,
      text: q.text,
      marks: Number(q.marks),
      level: q.cognitive_level,
      topicId: q.topic_id,
      topicName: q.topic_name,
      memo: q.memo,
      paperTitle: q.paper_title,
      paperId: q.paper_id,
    }));
}

export async function addFromBank(paper: PaperDetail, sectionId: string, picks: BankQuestion[]): Promise<void> {
  let position = Math.max(0, ...paper.questions.filter((q) => q.sectionId === sectionId).map((q) => q.position));
  const rows = picks.map((q) => ({
    paper_id: paper.id,
    section_id: sectionId,
    position: ++position,
    text: q.text,
    marks: q.marks,
    cognitive_level: q.level,
    topic_id: q.topicId,
    memo: q.memo,
  }));
  const { error } = await supabase.from('paper_questions').insert(rows);
  if (error) throw error;
}

/** Subjects and grades the teacher teaches (for browsing the bank). */
export async function loadBankScopes(): Promise<{ subjectId: string; grade: number; label: string }[]> {
  const { data, error } = await supabase.from('classes').select('subject_id, grade, subjects(name)');
  if (error) throw error;
  const m = new Map<string, { subjectId: string; grade: number; label: string }>();
  for (const c of (data ?? []) as any[]) {
    const key = `${c.subject_id}:${c.grade}`;
    if (!m.has(key)) m.set(key, { subjectId: c.subject_id, grade: c.grade, label: `${c.subjects?.name ?? ''} ${gradeLabel(c.grade)}`.trim() });
  }
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
}

// ---------- Publish and print -------------------------------------------

export async function publishPaper(paperId: string, classIds: string[], passPercent: number): Promise<string> {
  const { data, error } = await supabase.rpc('publish_paper', { p_paper_id: paperId, p_class_ids: classIds, p_pass: passPercent });
  if (error) throw error;
  return data as string;
}

export function toPrint(paper: PaperDetail, schoolName: string | null): PrintPaper {
  const sections = [...paper.sections].sort((a, b) => a.position - b.position);
  return {
    schoolName,
    subjectGrade: paper.subjectGrade,
    title: paper.title,
    dateLabel: paper.date ? prettyDate(paper.date) : null,
    durationMinutes: paper.durationMinutes,
    totalMarks: paper.questions.reduce((n, q) => n + q.marks, 0),
    instructions: paper.instructions,
    levels: paper.levels,
    sections: sections
      .map((s, i) => ({
        letter: sectionLetter(i),
        title: s.title,
        questions: paper.questions
          .filter((q) => q.sectionId === s.id)
          .sort((a, b) => a.position - b.position)
          .map((q) => ({ number: paper.numbers.get(q.id) ?? '', text: q.text, marks: q.marks, level: q.level, topicName: q.topicName, memo: q.memo })),
      }))
      .filter((s) => s.questions.length > 0),
  };
}

export async function previewPaper(paper: PaperDetail, schoolName: string | null): Promise<void> {
  await Print.printAsync({ html: paperHtml(toPrint(paper, schoolName)) });
}

export async function exportPaper(paper: PaperDetail, schoolName: string | null, which: 'paper' | 'memo'): Promise<void> {
  const p = toPrint(paper, schoolName);
  const { uri } = await Print.printToFileAsync({ html: which === 'paper' ? paperHtml(p) : memoHtml(p) });
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ uri });
    return;
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: which === 'paper' ? 'Question paper' : 'Memorandum', UTI: 'com.adobe.pdf' });
}
