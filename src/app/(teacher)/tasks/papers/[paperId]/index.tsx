import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelBadge, LevelBar } from '@/components/paper-ui';
import { StudioTop } from '@/components/studio-top';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { addSection, deletePaper, deleteSection, exportPaper, loadPaper, moveQuestion, previewPaper, renameSection, type PaperDetail } from '@/lib/papers';
import { balance, sectionLetter, topicsCovered } from '@/lib/paper-rules';

const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });
const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m / 60} hour${m > 60 ? 's' : ''}`);
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function PaperEditor() {
  const { paperId, topicId } = useLocalSearchParams<{ paperId: string; topicId?: string }>();
  const { memberships } = useAuth();
  const schoolName = memberships.find((m) => m.status === 'approved')?.schoolName ?? null;
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!paperId) return;
    try {
      const p = await loadPaper(paperId);
      setPaper(p);
      setTitles(Object.fromEntries(p.sections.map((s) => [s.id, s.title])));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [paperId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function run(key: string, fn: () => Promise<unknown>, reload = true) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      if (reload) await load();
      setSavedAt(new Date().toISOString());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (!paper) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <StudioTop kicker="SET A PAPER" title="Paper" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const locked = paper.status === 'published';
  const b = balance(paper.questions, paper.targetMarks, paper.levels);
  const shortLevel = b.adviceTone === 'warn' && b.advice.includes(' short.') ? b.levels.find((l) => b.advice.startsWith(l.name)) : undefined;
  const covered = topicsCovered(paper.questions);
  const sections = [...paper.sections].sort((a, c) => a.position - c.position);
  const lastSection = sections[sections.length - 1];
  const noMemo = paper.questions.filter((q) => !q.memo).length;

  function openQuestion(sectionId: string, questionId?: string) {
    if (locked) return;
    router.push({
      pathname: '/tasks/papers/[paperId]/question',
      params: { paperId: paper!.id, sectionId, ...(questionId ? { questionId } : {}), ...(topicId ? { topicId } : {}) },
    });
  }

  function exportMenu() {
    Alert.alert('Export', 'Which PDF do you want?', [
      { text: 'Question paper', onPress: () => run('export', () => exportPaper(paper!, schoolName, 'paper'), false) },
      { text: 'Memo', onPress: () => run('export', () => exportPaper(paper!, schoolName, 'memo'), false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function sectionMenu(sectionId: string, count: number) {
    if (locked || sections.length < 2) return;
    Alert.alert('Delete this section?', count ? `Its ${count} question${count > 1 ? 's' : ''} will be deleted too.` : undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run('sec', () => deleteSection(sectionId)) },
    ]);
  }

  function confirmDelete() {
    Alert.alert('Delete this paper?', 'Its questions also leave your question bank.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run('del', async () => { await deletePaper(paper!.id); router.back(); }, false) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <StudioTop
          kicker="SET A PAPER"
          title={paper.title}
          right={<Text style={styles.saved}>{locked ? 'Used as assessment' : busy ? 'Saving…' : savedAt ? 'Saved · draft' : 'Draft'}</Text>}
        />

        <Pressable accessibilityRole="button" accessibilityLabel="Edit paper details" onPress={() => !locked && router.push({ pathname: '/tasks/papers/[paperId]/details', params: { paperId: paper.id } })} style={styles.chips}>
          <Text style={styles.chip}>{paper.subjectGrade}</Text>
          <Text style={styles.chip}>{num(paper.targetMarks)} marks</Text>
          {paper.durationMinutes ? <Text style={styles.chip}>{durLabel(paper.durationMinutes)}</Text> : null}
          {paper.date ? <Text style={styles.chip}>{shortDate(paper.date)}</Text> : null}
          {!locked && <Ionicons name="create-outline" size={18} color={colors.textMuted} style={{ alignSelf: 'center' }} />}
        </Pressable>

        {/* Marks + balance */}
        <View style={styles.card}>
          <View style={styles.between}>
            <Text style={styles.cardTitle}>Marks allocated</Text>
            <Text style={styles.cardTitle}>
              {num(b.allocated)} <Text style={styles.muted}>/ {num(b.target)}</Text>
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.min(100, (100 * b.allocated) / b.target)}%`, backgroundColor: b.allocated > b.target ? colors.danger : colors.primary }]} />
          </View>
          <Text style={[styles.cardTitle, { marginTop: 8 }]}>Cognitive level balance</Text>
          {b.levels.map((l) => (
            <LevelBar key={l.level} name={l.name} percent={l.percent} target={l.target} marks={l.marks} highlight={shortLevel?.level === l.level} />
          ))}
          <Text style={[styles.advice, b.adviceTone === 'good' && styles.adviceGood]}>{b.advice}</Text>
        </View>

        {covered.length > 0 && (
          <>
            <Text style={styles.section}>Topics covered</Text>
            <View style={styles.wrap}>
              {covered.map((t) => (
                <Text key={t.topicId} style={styles.topic}>
                  {t.name} · {num(t.marks)}
                </Text>
              ))}
            </View>
          </>
        )}

        {/* Sections and questions */}
        <View style={styles.card}>
          {sections.map((s, si) => {
            const qs = paper.questions.filter((q) => q.sectionId === s.id).sort((a, c) => a.position - c.position);
            const total = qs.reduce((n, q) => n + q.marks, 0);
            return (
              <View key={s.id} style={si > 0 && styles.sectionGap}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionLetter}>Section {sectionLetter(si)} ·</Text>
                  <TextInput
                    value={titles[s.id] ?? ''}
                    onChangeText={(t) => setTitles({ ...titles, [s.id]: t })}
                    onEndEditing={() => (titles[s.id] ?? '') !== s.title && run('sec', () => renameSection(s.id, titles[s.id] ?? ''), false)}
                    placeholder="Name this section"
                    placeholderTextColor={colors.textMuted}
                    editable={!locked}
                    style={styles.sectionTitle}
                  />
                  <Pressable onLongPress={() => sectionMenu(s.id, qs.length)} accessibilityHint="Long press to delete the section">
                    <Text style={styles.sectionMarks}>{num(total)} marks</Text>
                  </Pressable>
                </View>
                {qs.length === 0 && <Muted>No questions in this section yet.</Muted>}
                {qs.map((q, qi) => (
                  <Pressable key={q.id} accessibilityRole="button" onPress={() => openQuestion(s.id, q.id)} style={[styles.q, qi > 0 && styles.divider]}>
                    <Text style={styles.qNum}>{paper.numbers.get(q.id)}</Text>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.qText}>{q.text}</Text>
                      {!q.memo && <Text style={styles.noMemo}>No memo answer yet</Text>}
                    </View>
                    <View style={styles.qRight}>
                      <Text style={styles.qMarks}>({num(q.marks)})</Text>
                      <LevelBadge level={q.level} levels={paper.levels} />
                      {!locked && qi > 0 && (
                        <Pressable accessibilityLabel="Move up" onPress={() => run('move', () => moveQuestion(paper, q.id, -1))} hitSlop={8}>
                          <Ionicons name="arrow-up" size={14} color={colors.textMuted} />
                        </Pressable>
                      )}
                    </View>
                  </Pressable>
                ))}
              </View>
            );
          })}

          {!locked && (
            <>
              <View style={[styles.row, { marginTop: 12 }]}>
                <Pressable accessibilityRole="button" onPress={() => openQuestion(lastSection.id)} style={[styles.outline, { flex: 1 }]}>
                  <Text style={styles.outlineText}>+ Question</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/tasks/papers/[paperId]/bank', params: { paperId: paper.id, sectionId: lastSection.id } })}
                  style={[styles.plain, { flex: 1 }]}>
                  <Text style={styles.plainText}>From bank</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" onPress={() => run('sec', () => addSection(paper))} style={styles.addSection}>
                <Text style={styles.addSectionText}>+ Add section {sectionLetter(sections.length)}</Text>
              </Pressable>
            </>
          )}
        </View>

        <View style={styles.memoNote}>
          <Ionicons name="checkmark" size={16} color={colors.primary} />
          <Text style={styles.memoText}>
            Memo builds as you go — each question keeps its answer and mark allocation.
            {noMemo ? ` ${noMemo} question${noMemo > 1 ? 's' : ''} still need${noMemo > 1 ? '' : 's'} an answer.` : ''}
          </Text>
        </View>

        {error && <ErrorText>{error}</ErrorText>}

        <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={!paper.questions.length} onPress={() => run('prev', () => previewPaper(paper, schoolName), false)} style={[styles.bottomBtn, styles.bottomPlain]}>
            <Text style={styles.plainText}>Preview paper</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!paper.questions.length} onPress={exportMenu} style={[styles.bottomBtn, styles.bottomPrimary]}>
            {busy === 'export' ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Export paper + memo</Text>}
          </Pressable>
        </View>

        {locked ? (
          paper.assessmentId && (
            <Button title="Open the assessment" variant="secondary" onPress={() => router.push({ pathname: '/tasks/[assessmentId]', params: { assessmentId: paper.assessmentId! } })} />
          )
        ) : (
          <>
            <Button
              title="Use as assessment (capture marks)"
              variant="secondary"
              disabled={!paper.questions.length}
              onPress={() => router.push({ pathname: '/tasks/papers/[paperId]/publish', params: { paperId: paper.id } })}
            />
            <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.delete}>
              <Text style={styles.deleteText}>Delete paper</Text>
            </Pressable>
          </>
        )}
        {locked && <Muted>This paper is an assessment now, so its questions are locked to keep the marks correct. You can still export it.</Muted>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  saved: { fontSize: 13, color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { fontSize: 13, fontWeight: '600', color: colors.text, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { color: colors.textMuted, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#E8EBE7', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  advice: { backgroundColor: colors.accentTint, color: colors.accent, borderRadius: 12, padding: 12, fontSize: 13.5, lineHeight: 19, marginTop: 6, overflow: 'hidden' },
  adviceGood: { backgroundColor: colors.primaryTint, color: colors.primaryDark },
  section: { fontSize: 16, fontWeight: '700', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: { fontSize: 13, color: colors.primaryDark, backgroundColor: colors.primaryTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
  sectionGap: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  sectionLetter: { fontSize: 15, fontWeight: '700', color: colors.text },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text, paddingVertical: 6 },
  sectionMarks: { fontSize: 13, color: colors.textMuted, paddingVertical: 8 },
  q: { flexDirection: 'row', gap: 12, paddingVertical: 12, minHeight: 48 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  qNum: { width: 30, fontSize: 14, fontWeight: '700', color: colors.text },
  qText: { fontSize: 14.5, lineHeight: 20, color: colors.text },
  noMemo: { fontSize: 12, color: colors.accent },
  qRight: { alignItems: 'flex-end', gap: 6 },
  qMarks: { fontSize: 14, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', gap: 10 },
  outline: { minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  outlineText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  plain: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  plainText: { fontSize: 15, fontWeight: '700', color: colors.text },
  addSection: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  addSectionText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  memoNote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 4 },
  memoText: { flex: 1, fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  bottomBtn: { flex: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  bottomPlain: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  bottomPrimary: { backgroundColor: colors.hero },
  primaryText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  delete: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 14, color: colors.danger, fontWeight: '600' },
});
