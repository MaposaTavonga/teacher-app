// Files on the phone: share a mark sheet, pick a spreadsheet, and
// upload / open / remove question papers and memos.
import { decode } from 'base64-arraybuffer';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Linking } from 'react-native';

import { supabase } from './supabase';

const BUCKET = 'assessment-files';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type MaterialKind = 'paper' | 'memo' | 'other';

export type AssessmentFile = {
  id: string;
  kind: MaterialKind;
  fileName: string;
  storagePath: string;
};

function safeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'file';
}

/** Save an .xlsx (base64) to the phone and open the share sheet (WhatsApp, email, Drive…). */
export async function shareSpreadsheet(base64: string, fileName: string, dialogTitle = 'Send the mark sheet'): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  const path = `${FileSystem.cacheDirectory}${safeFileName(fileName)}`;
  await FileSystem.writeAsStringAsync(path, base64, { encoding: FileSystem.EncodingType.Base64 });
  await Sharing.shareAsync(path, {
    mimeType: XLSX_MIME,
    dialogTitle,
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  });
}

/** Let the teacher choose a filled-in mark sheet. Returns null if they cancel. */
export async function pickSpreadsheet(): Promise<{ name: string; base64: string } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [XLSX_MIME, 'application/vnd.ms-excel', 'text/csv', 'text/comma-separated-values', 'application/octet-stream'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const file = res.assets[0];
  const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  return { name: file.name, base64 };
}

/** Pick a PDF or photo and attach it to an assessment. Returns null if they cancel. */
export async function uploadMaterial(assessmentId: string, kind: MaterialKind): Promise<AssessmentFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const file = res.assets[0];
  if (file.size && file.size > 15 * 1024 * 1024) throw new Error('That file is larger than 15 MB. Try a smaller PDF or photo.');

  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('You are not logged in.');

  const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  const storagePath = `${assessmentId}/${Date.now()}-${safeFileName(file.name)}`;

  const up = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, decode(base64), { contentType: file.mimeType ?? 'application/octet-stream', upsert: false });
  if (up.error) throw up.error;

  const { data, error } = await supabase
    .from('assessment_files')
    .insert({ assessment_id: assessmentId, kind, file_name: file.name, storage_path: storagePath, uploaded_by: userId })
    .select('id, kind, file_name, storage_path')
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath]); // don't leave an orphan file behind
    throw error;
  }
  return { id: data.id, kind: data.kind, fileName: data.file_name, storagePath: data.storage_path };
}

/** Open an attached file in the phone's viewer, through a link that expires in 10 minutes. */
export async function openMaterial(file: AssessmentFile): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.storagePath, 600);
  if (error) throw error;
  await Linking.openURL(data.signedUrl);
}

export async function removeMaterial(file: AssessmentFile): Promise<void> {
  const { error } = await supabase.from('assessment_files').delete().eq('id', file.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([file.storagePath]);
}
