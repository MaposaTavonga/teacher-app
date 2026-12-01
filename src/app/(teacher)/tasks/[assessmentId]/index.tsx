import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Pill, ProgressBar, SectionTitle, SmallButton } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { prettyDate } from '@/lib/dates';
import { buildMarkSheet } from '@/lib/excel';
import { openMaterial, removeMaterial, shareSpreadsheet, uploadMaterial, type AssessmentFile, type MaterialKind } from '@/lib/files';
import { showNumber } from '@/lib/numbers';
import { loadReleaseState, setResultsReleased } from '@/lib/learner';
import { loadClassLearners } from '@/lib/register';
import { deleteAssessment, loadWorkspace, typeLabel, type ClassProgress, type Workspace } from '@/lib/studio';

const KIND_LABEL: Record<MaterialKind, string> = { paper: 'Question paper', memo: 'Memo', other: 'Other' };

export default function AssessmentWorkspace() {
  const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // which action is running
  const [released, setReleased] = useState<Record<string, string | null>>({});

  const load = useCallback(async () => {
    if (!assessmentId) return;
    try {
      setError(null);
      const w = await loadWorkspace(assessmentId);
      setWs(w);
      // Release state needs 012; without it the workspace still works.
      loadReleaseState(w.classes.map((c) => c.taskId))
        .then(setReleased)
        .catch(() => setReleased({}));
    } catch (e: any) {
      setError(e.message);
    }
  }, [assessmentId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  async function downloadSheet(c: ClassProgress) {
    if (!ws) return;
    await run(`sheet-${c.taskId}`, async () => {
      const learners = await loadClassLearners(c.classId);
      const base64 = buildMarkSheet({
        taskId: c.taskId,
        assessmentTitle: ws.title,
        className: c.className,
        totalMarks: ws.totalMarks,
        questions: ws.questions.map((q) => ({ id: q.id, label: q.label, maxMarks: q.maxMarks })),
        learners,
      });
      await shareSpreadsheet(base64, `${ws.title} - ${c.className}.xlsx`);
    });
  }

  async function addFile(kind: MaterialKind) {
    if (!ws) return;
    await run(`add-${kind}`, async () => {
      const f = await uploadMaterial(ws.id, kind);
      if (f) await load();
    });
  }

  function confirmRemove(f: AssessmentFile) {
    Alert.alert('Remove file?', `${f.fileName} will be deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(`rm-${f.id}`, async () => { await removeMaterial(f); await load(); }) },
    ]);
  }

  function confirmDelete() {
    if (!ws) return;
    const captured = ws.classes.reduce((n, c) => n + c.captured, 0);
    Alert.alert(
      'Delete assessment?',
      captured > 0
        ? `This also deletes the ${captured} marks already captured. This can't be undone.`
        : 'This removes it from every class.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => run('delete', async () => { await deleteAssessment(ws.id); router.back(); }),
        },
      ]
    );
  }

  if (!ws) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Assessment" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const anyCaptured = ws.classes.some((c) => c.captured > 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader
          title={ws.title}
          subtitle={`${typeLabel(ws.type)} · ${prettyDate(ws.date)} · ${showNumber(ws.totalMarks)} marks · pass ${showNumber(ws.passPercent)}%`}
        />
        {error && <ErrorText>{error}</ErrorText>}

        {/* Results */}
        <Button
          title={anyCaptured ? 'See results and next steps' : 'Results appear once marks are captured'}
          onPress={() => router.push({ pathname: '/tasks/[assessmentId]/results', params: { assessmentId: ws.id } })}
          disabled={!anyCaptured}
        />
        {anyCaptured && (
          <Button
            title="Analysis of Results (table, graph, statistics)"
            variant="secondary"
            onPress={() => router.push({ pathname: '/tasks/[assessmentId]/analysis', params: { assessmentId: ws.id } })}
          />
        )}

        {/* Capture per class */}
        <SectionTitle>Capture marks</SectionTitle>
        {ws.classes.map((c) => {
          const done = c.enrolled > 0 && c.captured >= c.enrolled;
          return (
            <Card key={c.taskId}>
              <View style={styles.rowBetween}>
                <Text style={styles.className}>{c.className}</Text>
                <Pill text={done ? 'All captured' : `${c.captured} of ${c.enrolled}`} tone={done ? 'good' : 'warn'} />
              </View>
              <ProgressBar done={c.captured} total={c.enrolled} />
              <View style={styles.buttons}>
                <SmallButton
                  label={busy === `sheet-${c.taskId}` ? 'Preparing…' : 'Excel sheet'}
                  onPress={() => downloadSheet(c)}
                />
                <SmallButton
                  label="Upload sheet"
                  onPress={() => router.push({ pathname: '/tasks/[assessmentId]/upload/[taskId]', params: { assessmentId: ws.id, taskId: c.taskId } })}
                />
                <SmallButton
                  label="Type marks"
                  primary
                  onPress={() => router.push({ pathname: '/tasks/[assessmentId]/capture/[taskId]', params: { assessmentId: ws.id, taskId: c.taskId } })}
                />
              </View>
              {c.captured > 0 && (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !!released[c.taskId] }}
                  onPress={() =>
                    released[c.taskId]
                      ? Alert.alert('Hide results from learners?', `Learners in ${c.className} will stop seeing their marks for this assessment.`, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Hide', style: 'destructive', onPress: () => run(`rel-${c.taskId}`, async () => { await setResultsReleased(c.taskId, false); await load(); }) },
                        ])
                      : Alert.alert(
                          'Release results to learners?',
                          `Learners in ${c.className} (and their parents) will see their own mark and the class average.${done ? '' : ' Not all marks are captured yet.'}`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Release', onPress: () => run(`rel-${c.taskId}`, async () => { await setResultsReleased(c.taskId, true); await load(); }) },
                          ]
                        )
                  }
                  style={[styles.release, released[c.taskId] && styles.releaseOn]}>
                  <Ionicons name={released[c.taskId] ? 'eye-outline' : 'eye-off-outline'} size={18} color={released[c.taskId] ? colors.primaryDark : colors.textMuted} />
                  <Text style={[styles.releaseText, released[c.taskId] && { color: colors.primaryDark }]}>
                    {busy === `rel-${c.taskId}` ? 'Saving…' : released[c.taskId] ? 'Released to learners · tap to hide' : 'Not released to learners · tap to release'}
                  </Text>
                </Pressable>
              )}
            </Card>
          );
        })}
        <Muted>Excel: download the sheet, fill in the marks as you normally would, then upload it. The app checks it before saving.</Muted>

        {/* Material */}
        <SectionTitle>Question paper and memo</SectionTitle>
        <Card>
          {ws.files.length === 0 && <Muted>Nothing attached yet. Keep the paper and memo with the marks.</Muted>}
          {ws.files.map((f) => (
            <View key={f.id} style={styles.fileRow}>
              <Pressable accessibilityRole="button" onPress={() => run(`open-${f.id}`, () => openMaterial(f))} style={styles.fileMain}>
                <Ionicons name="document-text-outline" size={22} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {f.fileName}
                  </Text>
                  <Text style={styles.fileKind}>{KIND_LABEL[f.kind]}</Text>
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${f.fileName}`} onPress={() => confirmRemove(f)} style={styles.iconBtn}>
                <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          ))}
          <View style={styles.buttons}>
            <SmallButton label={busy === 'add-paper' ? 'Uploading…' : 'Add paper'} onPress={() => addFile('paper')} />
            <SmallButton label={busy === 'add-memo' ? 'Uploading…' : 'Add memo'} onPress={() => addFile('memo')} />
          </View>
        </Card>

        {/* Questions */}
        <SectionTitle>Questions</SectionTitle>
        <Card>
          {ws.questions.length === 0 ? (
            <Muted>No questions added. Marks are captured as one total, so there's no topic analysis for this assessment.</Muted>
          ) : (
            ws.questions.map((q) => (
              <View key={q.id} style={styles.rowBetween}>
                <Text style={styles.qLabel}>
                  {q.label} <Text style={styles.qMarks}>· {showNumber(q.maxMarks)} marks</Text>
                </Text>
                <Text style={styles.qTopic} numberOfLines={1}>
                  {q.topicName ?? 'No topic'}
                </Text>
              </View>
            ))
          )}
        </Card>

        <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.delete}>
          <Text style={styles.deleteText}>Delete assessment</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  release: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#F1F3F0' },
  releaseOn: { backgroundColor: colors.primaryTint },
  releaseText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.textMuted },
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  className: { fontSize: 16, fontWeight: '700', color: colors.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fileMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  fileName: { fontSize: 14, fontWeight: '600', color: colors.text },
  fileKind: { fontSize: 12, color: colors.textMuted },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  qLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  qMarks: { fontWeight: '400', color: colors.textMuted },
  qTopic: { flexShrink: 1, fontSize: 13, color: colors.primaryDark },
  delete: { alignItems: 'center', paddingVertical: 14, marginTop: 8 },
  deleteText: { fontSize: 15, fontWeight: '600', color: colors.danger },
});
