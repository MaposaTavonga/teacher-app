// Learner side: the learner's own dashboard, and study material (shared by teachers).
import { decode } from 'base64-arraybuffer';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Linking } from 'react-native';

import { supabase } from './supabase';

const BUCKET = 'study-materials';

export type MaterialKind = 'notes' | 'worksheet' | 'past_paper' | 'memo' | 'video' | 'link' | 'other';
export const MATERIAL_KINDS: { value: MaterialKind; label: string }[] = [
  { value: 'notes', label: 'Notes' },
  { value: 'worksheet', label: 'Worksheet' },
  { value: 'past_paper', label: 'Past paper' },
  { value: 'memo', label: 'Memo' },
  { value: 'video', label: 'Video' },
  { value: 'link', label: 'Link' },
  { value: 'other', label: 'Other' },
];
export const kindLabel = (k: string) => MATERIAL_KINDS.find((x) => x.value === k)?.label ?? 'Material';

export type Material = {
  id: string;
  title: string;
  kind: MaterialKind;
  classId: string;
  className?: string;
  subject?: string;
  topicId: string | null;
  topic: string | null;
  storagePath: string | null;
  url: string | null;
  fileName: string | null;
  createdAt: string;
};

export type LearnerResult = {
  taskId: string;
  title: string;
  type: string;
  date: string;
  classId: string;
  className: string;
  subject: string;
  totalMarks: number;
  passPercent: number;
  mark: number | null;
  absent: boolean;
  percent: number | null;
  classAverage: number | null;
  topics: { topic: string; percent: number }[];
};

export type LearnerTopic = {
  classId: string;
  className: string;
  subject: string;
  topicId: string;
  topic: string;
  percent: number;
  missedLessons: string[]; // dates
};

export type Dashboard = {
  learner: { id: string; firstName: string; name: string };
  classes: { id: string; name: string; subject: string; grade: number }[];
  upcoming: { title: string; type: string; date: string; totalMarks: number; className: string; subject: string }[];
  results: LearnerResult[];
  topics: LearnerTopic[];
  missed: { classId: string; className: string; topicId: string; topic: string; dates: string[] }[];
  partners: { partner: string; theyHelpWith: string | null; youHelpWith: string | null; className: string }[];
  materials: Material[];
  parentCode: string | null;
  parentJoined: boolean;
};

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The signed-in learner's dashboard (or a child's, for a joined parent). */
export async function loadDashboard(learnerId?: string): Promise<Dashboard> {
  const { data, error } = await supabase.rpc('learner_dashboard', learnerId ? { p_learner_id: learnerId } : {});
  if (error) throw error;
  const d = data as any;
  return {
    ...d,
    results: (d.results ?? []).map((r: any) => ({
      ...r,
      totalMarks: Number(r.totalMarks),
      passPercent: Number(r.passPercent ?? 50),
      mark: n(r.mark),
      percent: n(r.percent),
      classAverage: n(r.classAverage),
      topics: (r.topics ?? []).map((t: any) => ({ topic: t.topic, percent: Number(t.percent) })),
    })),
    topics: (d.topics ?? []).map((t: any) => ({ ...t, percent: Number(t.percent), missedLessons: t.missedLessons ?? [] })),
    upcoming: (d.upcoming ?? []).map((u: any) => ({ ...u, totalMarks: Number(u.totalMarks) })),
  };
}

/** Subject → term average of my released results. */
export function subjectAverages(results: LearnerResult[]): { subject: string; className: string; classId: string; average: number | null; count: number }[] {
  const m = new Map<string, { subject: string; className: string; classId: string; sum: number; count: number }>();
  for (const r of results) {
    const g = m.get(r.classId) ?? { subject: r.subject, className: r.className, classId: r.classId, sum: 0, count: 0 };
    if (r.percent !== null) {
      g.sum += r.percent;
      g.count++;
    }
    m.set(r.classId, g);
  }
  return [...m.values()].map((g) => ({ subject: g.subject, className: g.className, classId: g.classId, count: g.count, average: g.count ? Math.round((10 * g.sum) / g.count) / 10 : null }));
}

export async function openStudyMaterial(m: Pick<Material, 'storagePath' | 'url'>): Promise<void> {
  if (m.url) {
    await Linking.openURL(m.url.startsWith('http') ? m.url : `https://${m.url}`);
    return;
  }
  if (!m.storagePath) return;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(m.storagePath, 600);
  if (error) throw error;
  await Linking.openURL(data.signedUrl);
}

// ---------- Teacher: share study material ------------------------------

export async function listMaterials(classId: string): Promise<Material[]> {
  const { data, error } = await supabase
    .from('study_materials')
    .select('id, title, kind, class_id, topic_id, storage_path, url, file_name, created_at, topics(name)')
    .eq('class_id', classId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as any[]).map((m) => ({
    id: m.id,
    title: m.title,
    kind: m.kind,
    classId: m.class_id,
    topicId: m.topic_id,
    topic: m.topics?.name ?? null,
    storagePath: m.storage_path,
    url: m.url,
    fileName: m.file_name,
    createdAt: m.created_at,
  }));
}

export type PickedFile = { uri: string; name: string; mimeType: string | null; size: number | null };

export async function pickStudyFile(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*', 'application/*', 'text/*'], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return null;
  const f = res.assets[0];
  if (f.size && f.size > 20 * 1024 * 1024) throw new Error('That file is larger than 20 MB. Try a smaller file.');
  return { uri: f.uri, name: f.name, mimeType: f.mimeType ?? null, size: f.size ?? null };
}

export async function addMaterial(input: { classId: string; title: string; kind: MaterialKind; topicId: string | null; file?: PickedFile | null; url?: string | null }): Promise<void> {
  const title = input.title.trim();
  if (!title) throw new Error('Give it a title learners will understand.');
  let storagePath: string | null = null;
  if (input.file) {
    const base64 = await FileSystem.readAsStringAsync(input.file.uri, { encoding: FileSystem.EncodingType.Base64 });
    storagePath = `${input.classId}/${Date.now()}-${input.file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80)}`;
    const up = await supabase.storage.from(BUCKET).upload(storagePath, decode(base64), { contentType: input.file.mimeType ?? 'application/octet-stream', upsert: false });
    if (up.error) throw up.error;
  } else if (!input.url?.trim()) {
    throw new Error('Choose a file or paste a link.');
  }
  const { error } = await supabase.from('study_materials').insert({
    class_id: input.classId,
    title,
    kind: input.kind,
    topic_id: input.topicId,
    storage_path: storagePath,
    url: storagePath ? null : input.url!.trim(),
    file_name: input.file?.name ?? null,
  });
  if (error) {
    if (storagePath) await supabase.storage.from(BUCKET).remove([storagePath]);
    throw error;
  }
}

export async function deleteMaterial(m: Material): Promise<void> {
  const { error } = await supabase.from('study_materials').delete().eq('id', m.id);
  if (error) throw error;
  if (m.storagePath) await supabase.storage.from(BUCKET).remove([m.storagePath]);
}

// ---------- Teacher: release results -----------------------------------

export async function setResultsReleased(taskId: string, release: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_results_released', { p_task_id: taskId, p_release: release });
  if (error) throw error;
}

export async function loadReleaseState(taskIds: string[]): Promise<Record<string, string | null>> {
  if (!taskIds.length) return {};
  const { data, error } = await supabase.from('tasks').select('id, results_released_at').in('id', taskIds);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as any[]).map((t) => [t.id, t.results_released_at]));
}
