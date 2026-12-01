// Parent side: children found by cellphone number, and attendance.
import { supabase } from './supabase';

export type Child = { id: string; firstName: string; name: string };
export type MyChildren = { children: Child[]; waiting: string[]; phone: string | null };
export type FindResult = { phone: string | null; linked: number; pending: number };
export type Attendance = {
  present: number;
  late: number;
  absent: number;
  absences: { date: string; className: string; topic: string | null; status: 'absent' | 'late' }[];
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) throw error;
  return data as T;
}

export const myChildren = () => rpc<MyChildren>('my_children');
export const findMyChildren = () => rpc<FindResult>('find_my_children');
export const setMyPhone = (phone: string) => rpc<FindResult>('set_my_phone', { p_phone: phone });
/** Learner: save "My parent's number". Returns how many parent accounts were matched. */
export const setParentPhone = (phone: string) => rpc<number>('set_parent_phone', { p_phone: phone });
export const loadAttendance = (learnerId: string, since?: string) =>
  rpc<Attendance>('learner_attendance', since ? { p_learner_id: learnerId, p_since: since } : { p_learner_id: learnerId });

export function attendanceRate(a: Attendance | null): number | null {
  if (!a) return null;
  const all = a.present + a.late + a.absent;
  return all ? Math.round((100 * (a.present + a.late)) / all) : null;
}
