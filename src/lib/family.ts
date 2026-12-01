// Joining: learners join a class with the teacher's class code; each learner
// then gets a personal parent code to give their parent.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { loadClassLearners } from './register';
import { supabase } from './supabase';

// Change this once the app has its real name.
export const APP_NAME = 'Teacher App';

export type JoinRequest = {
  id: string;
  learnerId: string;
  learnerName: string;
  fullName: string;
  phone: string | null;
  relationship: string | null;
  createdAt: string;
  matchedBy: string | null; // 'learner_phone' | 'school_record' | null (parent code)
};

export type RosterRow = {
  learnerId: string;
  name: string;
  firstName: string;
  learnerNumber: string | null;
  hasAccount: boolean; // the learner signed up and joined
  parentsJoined: number;
  pending: number; // parent requests waiting
};

export type RemovedLearner = { learnerId: string; name: string; removedOn: string | null };

export type ClassJoining = {
  code: string;
  open: boolean;
  rows: RosterRow[];
  learnersJoined: number;
  parentsJoined: number; // learners with at least one parent joined
  requests: JoinRequest[];
  removed: RemovedLearner[];
};

export type JoinedParent = { name: string; relationship: string | null; phone: string | null; joinedAt: string | null };

export type LearnerFamily = {
  code: string | null;
  parents: JoinedParent[];
  learnerJoined: boolean;
  learnerJoinedAt: string | null;
  requests: JoinRequest[];
};

function mapRequests(data: any[], names: Map<string, string>): JoinRequest[] {
  return data.map((r) => ({
    id: r.id,
    learnerId: r.learner_id,
    learnerName: names.get(r.learner_id) ?? 'Learner',
    fullName: r.full_name,
    phone: r.phone,
    relationship: r.relationship,
    createdAt: r.created_at,
    matchedBy: r.matched_by ?? null,
  }));
}

// ---------- Teacher: class code and who has joined ---------------------

export async function loadClassJoining(classId: string): Promise<ClassJoining> {
  const [codeRes, classRes, learners, removedRes] = await Promise.all([
    supabase.rpc('get_class_code', { p_class_id: classId }),
    supabase.from('classes').select('join_open').eq('id', classId).maybeSingle(),
    loadClassLearners(classId),
    supabase.from('class_removed_learners').select('learner_id, first_name, last_name, left_on').eq('class_id', classId),
  ]);
  if (codeRes.error) throw codeRes.error;
  if (classRes.error) throw classRes.error;
  if (removedRes.error) throw removedRes.error;

  const ids = learners.map((l) => l.id);
  let status = new Map<string, any>();
  let requests: JoinRequest[] = [];
  if (ids.length) {
    const [statusRes, reqRes] = await Promise.all([
      supabase.from('learner_family_status').select('learner_id, parents_joined, learner_joined, pending_requests').in('learner_id', ids),
      supabase
        .from('family_join_requests')
        .select('*')
        .in('learner_id', ids)
        .eq('status', 'pending')
        .order('created_at'),
    ]);
    if (statusRes.error) throw statusRes.error;
    if (reqRes.error) throw reqRes.error;
    status = new Map((statusRes.data ?? []).map((s: any) => [s.learner_id, s]));
    requests = mapRequests(reqRes.data ?? [], new Map(learners.map((l) => [l.id, l.name])));
  }

  const rows: RosterRow[] = learners.map((l) => {
    const s = status.get(l.id);
    return {
      learnerId: l.id,
      name: l.name,
      firstName: l.name.split(' ')[0],
      learnerNumber: l.learnerNumber,
      hasAccount: !!s?.learner_joined,
      parentsJoined: s?.parents_joined ?? 0,
      pending: s?.pending_requests ?? 0,
    };
  });

  return {
    code: codeRes.data as string,
    open: (classRes.data as any)?.join_open ?? true,
    rows,
    learnersJoined: rows.filter((r) => r.hasAccount).length,
    parentsJoined: rows.filter((r) => r.parentsJoined > 0).length,
    requests,
    removed: ((removedRes.data ?? []) as any[])
      .filter((r) => !ids.includes(r.learner_id))
      .map((r) => ({ learnerId: r.learner_id, name: `${r.first_name} ${r.last_name === '-' ? '' : r.last_name}`.trim(), removedOn: r.left_on })),
  };
}

export async function resetClassCode(classId: string): Promise<string> {
  const { data, error } = await supabase.rpc('reset_class_code', { p_class_id: classId });
  if (error) throw error;
  return data as string;
}

export async function setClassJoining(classId: string, open: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_class_joining', { p_class_id: classId, p_open: open });
  if (error) throw error;
}

export async function restoreLearner(classId: string, learnerId: string): Promise<void> {
  const { error } = await supabase.rpc('restore_class_learner', { p_class_id: classId, p_learner_id: learnerId });
  if (error) throw error;
}

export async function decideRequest(requestId: string, approve: boolean): Promise<void> {
  const { error } = await supabase.rpc('decide_join_request', { p_request_id: requestId, p_approve: approve });
  if (error) throw error;
}

/** One learner: parent code, which parents have joined, and any waiting requests. */
export async function loadLearnerFamily(learnerId: string, learnerName: string): Promise<LearnerFamily> {
  const [statusRes, parentsRes, reqRes] = await Promise.all([
    supabase.from('learner_family_status').select('code, learner_joined, learner_joined_at').eq('learner_id', learnerId).maybeSingle(),
    supabase.from('learner_guardians').select('relationship, guardians(full_name, phone, user_id, joined_at)').eq('learner_id', learnerId),
    supabase
      .from('family_join_requests')
      .select('*')
      .eq('learner_id', learnerId)
      .eq('status', 'pending'),
  ]);
  for (const r of [statusRes, parentsRes, reqRes]) if (r.error) throw r.error;

  const parents = ((parentsRes.data ?? []) as any[])
    .filter((p) => p.guardians?.user_id)
    .map((p) => ({ name: p.guardians.full_name, relationship: p.relationship, phone: p.guardians.phone, joinedAt: p.guardians.joined_at }));

  const s = statusRes.data as any;
  return {
    code: s?.code ?? null,
    parents,
    learnerJoined: !!s?.learner_joined,
    learnerJoinedAt: s?.learner_joined_at ?? null,
    requests: mapRequests(reqRes.data ?? [], new Map([[learnerId, learnerName]])),
  };
}

// ---------- Sharing the class code -------------------------------------

export function classInviteMessage(className: string, code: string): string {
  return [
    `Join ${className} on ${APP_NAME}.`,
    ``,
    `1. Download the ${APP_NAME} app and create your own account.`,
    `2. Enter the class code: ${code}`,
    ``,
    `After you join, the app gives you a parent code. Give it to your parent or guardian so they can follow your progress.`,
  ].join('\n');
}

export async function shareClassCode(className: string, code: string): Promise<void> {
  await Share.share({ message: classInviteMessage(className, code) });
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** One A4 page to put on the board or the classroom door. */
export function classPosterHtml(className: string, code: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 18mm; }
    body { font-family: Helvetica, Arial, sans-serif; color: #1B1F1D; text-align: center; }
    h1 { font-size: 30pt; margin: 20mm 0 6mm; }
    .label { font-size: 14pt; color: #5B635E; margin-top: 14mm; }
    .code { font-family: Courier, monospace; font-size: 72pt; font-weight: bold; letter-spacing: 10px; color: #0F6E5C; margin: 4mm 0 14mm; }
    ol { text-align: left; font-size: 15pt; line-height: 1.6; max-width: 140mm; margin: 0 auto; }
  </style></head><body>
    <h1>${escape(className)}</h1>
    <div class="label">Class code</div>
    <div class="code">${escape(code)}</div>
    <ol>
      <li>Download the <b>${escape(APP_NAME)}</b> app and create your own account.</li>
      <li>Enter the class code above.</li>
      <li>Give the parent code the app shows you to your parent or guardian.</li>
    </ol>
  </body></html>`;
}

export async function printClassPoster(className: string, code: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: classPosterHtml(className, code) });
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ uri });
    return;
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Class code poster', UTI: 'com.adobe.pdf' });
}

// ---------- Everyone: the code box, and the learner / parent home ------

export type RedeemResult = { kind: 'school' | 'class' | 'parent'; status: string; name?: string };

export type JoinRole = 'learner' | 'parent' | 'teacher';

/** Redeem any code. With `expect`, the database explains if it's the wrong kind of code for this person. */
export async function redeemCode(code: string, expect?: JoinRole | null): Promise<RedeemResult> {
  const { data, error } = await supabase.rpc('redeem_code', expect ? { p_code: code.trim(), p_expect: expect } : { p_code: code.trim() });
  if (error) throw error;
  return data as RedeemResult;
}

export type FamilyHome = {
  learner: { name: string; parentCode: string | null; parentJoined: boolean; classes: string[] } | null;
  children: { name: string }[];
  waiting: string[]; // children whose teacher still has to approve this parent
};

export async function loadFamilyHome(): Promise<FamilyHome> {
  const { data, error } = await supabase.rpc('my_family_home');
  if (error) throw error;
  return data as FamilyHome;
}

export const hasFamilyRole = (f: FamilyHome | null) => !!f && (!!f.learner || f.children.length > 0 || f.waiting.length > 0);

export async function shareParentCode(firstName: string, code: string): Promise<void> {
  await Share.share({
    message: [
      `Hi! I've joined my class on ${APP_NAME}. You can follow my progress too.`,
      ``,
      `1. Download the ${APP_NAME} app and create your own account.`,
      `2. Enter my parent code: ${code}`,
      ``,
      `My teacher will confirm you. — ${firstName}`,
    ].join('\n'),
  });
}

/** Why this parent request exists, in words for the teacher. */
export function requestReason(r: JoinRequest): string {
  if (r.matchedBy === 'learner_phone') return `Their number matches the one ${r.learnerName.split(' ')[0]} added in the app.`;
  if (r.matchedBy === 'school_record') return "Their number matches the school's records.";
  return "They used the child's parent code.";
}
