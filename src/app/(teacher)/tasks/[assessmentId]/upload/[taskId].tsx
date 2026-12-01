import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Pill, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { readMarkSheet, type SheetReadResult } from '@/lib/excel';
import { pickSpreadsheet } from '@/lib/files';
import { loadCaptureData, saveMarks, type CaptureData } from '@/lib/studio';

export default function UploadSheet() {
  const { assessmentId, taskId } = useLocalSearchParams<{ assessmentId: string; taskId: string }>();
  const [data, setData] = useState<CaptureData | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [check, setCheck] = useState<SheetReadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pick' | 'save' | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!assessmentId || !taskId) return;
    loadCaptureData(assessmentId, taskId).then(setData).catch((e) => setError(e.message));
  }, [assessmentId, taskId]);

  async function choose() {
    if (!data || !taskId) return;
    setBusy('pick');
    setError(null);
    setSaved(null);
    try {
      const file = await pickSpreadsheet();
      if (!file) return;
      setFileName(file.name);
      setCheck(
        readMarkSheet(file.base64, {
          taskId,
          assessmentTitle: data.workspace.title,
          className: data.cls.className,
          totalMarks: data.workspace.totalMarks,
          questions: data.workspace.questions.map((q) => ({ id: q.id, label: q.label, maxMarks: q.maxMarks })),
          learners: data.learners,
        })
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!check || !taskId) return;
    setBusy('save');
    setError(null);
    try {
      const res = await saveMarks(taskId, check.entries);
      setSaved(`${check.entries.length} learners saved. ${res.captured} of ${res.enrolled} now captured for ${data?.cls.className}.`);
      setCheck(null);
      setFileName(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Upload mark sheet" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const wrongSheet = check?.issues.some((i) => i.kind === 'wrong-sheet' || i.row === null);
  const overwrite = check ? check.entries.filter((e) => data.existing[e.learnerId]).length : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title="Upload mark sheet" subtitle={`${data.workspace.title} · ${data.cls.className}`} />

        {!check && !saved && (
          <Muted>Choose the Excel sheet you filled in (downloaded from this assessment). You'll see a check before anything is saved.</Muted>
        )}

        <Button
          title={check ? 'Choose a different file' : 'Choose filled-in sheet'}
          variant={check ? 'secondary' : 'primary'}
          onPress={choose}
          loading={busy === 'pick'}
        />

        {saved && (
          <View style={styles.savedBox}>
            <Text style={styles.savedTitle}>{'✓'} Marks saved</Text>
            <Text style={styles.savedText}>{saved}</Text>
          </View>
        )}
        {saved && (
          <Button
            title="See results"
            variant="secondary"
            onPress={() => router.push({ pathname: '/tasks/[assessmentId]/results', params: { assessmentId: data.workspace.id } })}
          />
        )}

        {check && (
          <>
            <View style={styles.fileRow}>
              <Ionicons name="document-outline" size={20} color={colors.textMuted} />
              <Text style={styles.fileName} numberOfLines={1}>
                {fileName}
              </Text>
            </View>

            <View style={styles.pills}>
              <Pill text={`${check.entries.length} ready to save`} tone="good" />
              {check.issues.length > 0 && <Pill text={`${check.issues.length} to check`} tone="warn" />}
              {check.missing.length > 0 && <Pill text={`${check.missing.length} with no marks`} tone="plain" />}
            </View>

            {check.issues.length > 0 && (
              <>
                <SectionTitle>Needs checking</SectionTitle>
                <Card>
                  {check.issues.map((i, n) => (
                    <View key={n} style={styles.issue}>
                      <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
                      <Text style={styles.issueText}>{i.message}</Text>
                    </View>
                  ))}
                  {!wrongSheet && (
                    <Muted>These rows won't be saved. Fix them in Excel and upload again, or type them in the app.</Muted>
                  )}
                </Card>
              </>
            )}

            {check.missing.length > 0 && (
              <>
                <SectionTitle>No marks in the sheet</SectionTitle>
                <Card>
                  <Text style={styles.missing}>{check.missing.join(', ')}</Text>
                  <Muted>Any marks they already have in the app stay as they are.</Muted>
                </Card>
              </>
            )}

            {overwrite > 0 && <Muted>{overwrite} learner{overwrite > 1 ? 's' : ''} already had marks; the sheet's marks will replace them.</Muted>}
            {error && <ErrorText>{error}</ErrorText>}

            {check.entries.length > 0 && (
              <Button title={`Save ${check.entries.length} learner${check.entries.length > 1 ? 's' : ''}' marks`} onPress={save} loading={busy === 'save'} />
            )}
          </>
        )}
        {!check && error && <ErrorText>{error}</ErrorText>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fileName: { flex: 1, fontSize: 14, color: colors.text },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  issue: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  issueText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  missing: { fontSize: 14, lineHeight: 20, color: colors.text },
  savedBox: { backgroundColor: colors.primaryTint, borderRadius: 14, padding: 14, gap: 4 },
  savedTitle: { fontSize: 16, fontWeight: '700', color: colors.primaryDark },
  savedText: { fontSize: 14, color: colors.primaryDark },
});
