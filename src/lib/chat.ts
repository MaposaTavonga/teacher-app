// Chat: every read and send goes through database functions that enforce
// who may talk to whom (see supabase/013_chat.sql).
import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';

const BUCKET = 'chat-images';

export type PersonKind = 'teacher' | 'learner' | 'parent';

export type ChatSummary = {
  id: string;
  kind: 'direct' | 'class';
  title: string;
  otherKind: PersonKind | null;
  readOnly: boolean;
  lastAt: string;
  last: string | null;
  unread: number;
};

export type ChatInfo = {
  id: string;
  kind: 'direct' | 'class';
  title: string;
  otherId: string | null;
  otherKind: PersonKind | null;
  canPost: boolean;
  isModerator: boolean;
  myKind: PersonKind | null;
  readOnly: boolean;
  teacherLearner: boolean;
  blocked: boolean;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderKind: PersonKind | null;
  mine: boolean;
  body: string | null;
  imagePath: string | null;
  removed: boolean;
  createdAt: string;
};

export type Contacts = {
  myKind: PersonKind | null;
  classes: { id: string; name: string }[];
  people: { id: string; name: string; kind: PersonKind; note: string | null }[];
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) throw error;
  return data as T;
}

export const myChats = () => rpc<ChatSummary[]>('my_chats');
export const unreadTotal = () => rpc<number>('chat_unread_total');
export const loadContacts = () => rpc<Contacts>('chat_contacts');
export const startDirectChat = (userId: string) => rpc<string>('start_direct_chat', { p_user: userId });
export const openClassChat = (classId: string) => rpc<string>('open_class_chat', { p_class: classId });
export const chatInfo = (conversationId: string) => rpc<ChatInfo>('chat_info', { p_conv: conversationId });
export const chatMessages = (conversationId: string, after?: string | null) =>
  rpc<ChatMessage[]>('chat_messages', after ? { p_conv: conversationId, p_after: after } : { p_conv: conversationId });
export const sendMessage = (conversationId: string, body: string, imagePath?: string | null) =>
  rpc<string>('send_message', { p_conv: conversationId, p_body: body, p_image_path: imagePath ?? null });
export const reportMessage = (messageId: string, reason?: string) => rpc<void>('report_message', { p_message: messageId, p_reason: reason ?? null });
export const removeMessage = (messageId: string) => rpc<void>('remove_message', { p_message: messageId });
export const setBlock = (userId: string, block: boolean) => rpc<void>('set_block', { p_user: userId, p_block: block });

/** Choose a photo (or take one) and upload it into the chat's folder. Returns the storage path, or null if cancelled. */
export async function pickChatPhoto(conversationId: string, source: 'library' | 'camera'): Promise<string | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(source === 'camera' ? 'Allow camera access in Settings to take a photo.' : 'Allow photo access in Settings to send a photo.');
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  const ext = asset.mimeType === 'image/png' ? 'png' : 'jpg';
  const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), { contentType: asset.mimeType ?? 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

/** Signed links for photos (valid for an hour). */
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}

export const KIND_LABEL: Record<PersonKind, string> = { teacher: 'Teacher', learner: 'Learner', parent: 'Parent' };

export function chatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
  const days = (now.getTime() - d.getTime()) / 86400000;
  if (days < 7) return d.toLocaleDateString('en-ZA', { weekday: 'short' });
  return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}
