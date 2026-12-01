import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { ProgressBar } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import type { MarkEntry } from '@/lib/excel';
import { parseNumber, showNumber } from '@/lib/numbers';
import { loadCaptureData, saveMarks, type CaptureData } from '@/lib/studio';

type Draft = { absent: boolean; total: string; q: Record<string, string> };

export default function CaptureMarks() {
  const { assessmentId, taskId } = useLocalSearchParams<{ assessmentId: string; taskId: string }>();
  const [data, setData] = useState<CaptureData | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!assessmentId || !taskId) return;
    loadCaptureData(assessmentId, taskId)
      .then((d) => {
        setData(d);
        const init: Record<string, Draft> = {};
        for (const l of d.learners) {
          const e = d.existing[l.id];
          init[l.id] = {
            absent: e?.absent ?? false,
            total: e && !e.absent && e.total !== null ? showNumber(e.total) : '',
            q: Object.fromEntries(d.workspace.questions.map((q) => [q.id, e?.questions[q.id] !== undefined ? showNumber(e.questions[q.id]) : ''])),
          };
        }
        setDrafts(init);
      })
      .catch((e) => setError(e.message));
  }, [assessmentId, taskId]);

  const questions = data?.workspace.questions ?? [];
  const hasQuestions = questions.length > 0;
  const totalMarks = data?.workspace.totalMarks ?? 0;

  /** Problems in one learner's row (empty = fine). */
  function rowProblem(d: Draft): string | null {
    if (d.absent) return null;
    if (hasQuestions) {
      for (const q of questions) {
        const n = parseNumber(d.q[q.id] ?? '');
        if (n === null) continue;
        if (Number.isNaN(n)) return `${q.label} isn't a number`;
        if (n < 0 || n > q.maxMarks) return `${q.label} must be 0–${showNumber(q.maxMarks)}`;
      }
      return null;
    }
    const n = parseNumber(d.total);
    if (n === null) return null;
    if (Number.isNaN(n)) return 'Not a number';
    if (n < 0 || n > totalMarks) return `Must be 0–${showNumber(totalMarks)}`;
    return null;
  }

  function rowTotal(d: Draft): number | null {
    if (d.absent) return null;
    if (!hasQuestions) {
      const n = parseNumber(d.total);
      return n === null || Number.isNaN(n) ? null : n;
    }
    let sum = 0;
    let any = false;
    for (const q of questions) {
      const n = parseNumber(d.q[q.id] ?? '');
      if (n !== null && !Number.isNaN(n)) {
        sum += n;
        any = true;
      }
    }
    return any ? sum : null;
  }

  const progress = useMemo(() => {
    const learners = data?.learners ?? [];
    const captured = learners.filter((l) => {
      const d = drafts[l.id];
      return d && (d.absent || rowTotal(d) !== null);
    }).length;
    const problems = learners.filter((l) => drafts[l.id] && rowProblem(drafts[l.id])).length;
    return { captured, total: learners.length, problems };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, data]);

  function update(learnerId: string, patch: Partial<Draft>) {
    setSaved(null);
    setDrafts((prev) => ({ ...prev, [learnerId]: { ...prev[learnerId], ...patch } }));
  }

  async function onSave() {
    if (!data || !taskId) return;
    if (progress.problems > 0) {
      setError(`Fix the ${progress.problems} highlighted row${progress.problems > 1 ? 's' : ''} first.`);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const entries: MarkEntry[] = data.learners.map((l) => {
        const d = drafts[l.id];
        const questionsOut: Record<string, number | null> = {};
        if (hasQuestions && !d.absent) {
          for (const q of questions) {
            const n = parseNumber(d.q[q.id] ?? '');
            questionsOut[q.id] = n === null || Number.isNaN(n) ? null : n;
          }
        }
        const total = hasQuestions ? null : parseNumber(d.total);
        return { learnerId: l.id, absent: d.absent, total: total === null || Number.isNaN(total) ? null : total, questions: questionsOut };
      });
      const res = await saveMarks(taskId, entries);
      setSaved(`Saved. ${res.captured} of ${res.enrolled} learners captured.`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.pad}>
          <BackHeader title="Type marks" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View style={{ gap: 12, marginBottom: 6 }}>
      <BackHeader title={data.cls.className} subtitle={`${data.workspace.title} · out of ${showNumber(totalMarks)}`} />
      <View style={styles.rowBetween}>
        <Text style={styles.progressText}>
          {progress.captured} of {progress.total} captured
        </Text>
        {progress.problems > 0 && <Text style={styles.problemText}>{progress.problems} to fix</Text>}
      </View>
      <ProgressBar done={progress.captured} total={progress.total} />
      <Muted>{hasQuestions ? 'Enter marks per question; the total adds up for you.' : 'Enter each learner’s total.'} Leave empty if not marked yet. Absent is never counted as 0.</Muted>
    </View>
  );

  const footer = (
    <View style={{ gap: 12, marginTop: 12, paddingBottom: 32 }}>
      {error && <ErrorText>{error}</ErrorText>}
      {saved && (
        <View style={styles.savedBox}>
          <Text style={styles.savedText}>{'✓'} {saved}</Text>
        </View>
      )}
      <Button title="Save marks" onPress={onSave} loading={saving} />
      {saved && (
        <Button
          title="See results"
          variant="secondary"
          onPress={() => router.push({ pathname: '/tasks/[assessmentId]/results', params: { assessmentId: data.workspace.id } })}
        />
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          data={data.learners}
          keyExtractor={(l) => l.id}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={<Muted>No learners in this class.</Muted>}
          contentContainerStyle={styles.pad}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const d = drafts[item.id];
            if (!d) return null;
            const problem = rowProblem(d);
            const total = rowTotal(d);
            return (
              <View style={[styles.row, problem && styles.rowProblem]}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.sub}>{item.learnerNumber ?? ''}</Text>
                  </View>
                  {hasQuestions && !d.absent && (
                    <Text style={styles.total}>{total === null ? '—' : `${showNumber(total)}/${showNumber(totalMarks)}`}</Text>
                  )}
                  {!hasQuestions && !d.absent && (
                    <TextInput
                      accessibilityLabel={`Total for ${item.name}`}
                      value={d.total}
                      onChangeText={(v) => update(item.id, { total: v })}
                      keyboardType="decimal-pad"
                      placeholder="—"
                      placeholderTextColor={colors.textMuted}
                      style={[styles.input, styles.totalInput]}
                    />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: d.absent }}
                    accessibilityLabel={`Absent: ${item.name}`}
                    onPress={() => update(item.id, { absent: !d.absent })}
                    style={[styles.absentBtn, d.absent && styles.absentOn]}>
                    <Text style={[styles.absentText, d.absent && { color: '#FFFFFF' }]}>Absent</Text>
                  </Pressable>
                </View>
                {hasQuestions && !d.absent && (
                  <View style={styles.qWrap}>
                    {questions.map((q) => (
                      <View key={q.id} style={styles.qCell}>
                        <Text style={styles.qLabel}>
                          {q.label} /{showNumber(q.maxMarks)}
                        </Text>
                        <TextInput
                          accessibilityLabel={`${q.label} for ${item.name}`}
                          value={d.q[q.id] ?? ''}
                          onChangeText={(v) => update(item.id, { q: { ...d.q, [q.id]: v } })}
                          keyboardType="decimal-pad"
                          placeholder="—"
                          placeholderTextColor={colors.textMuted}
                          style={styles.input}
                        />
                      </View>
                    ))}
                  </View>
                )}
                {problem && <Text style={styles.problemText}>{problem}</Text>}
              </View>
            );
          }}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  pad: { padding: 20, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  progressText: { fontSize: 15, fontWeight: '700', color: colors.text },
  problemText: { fontSize: 13, fontWeight: '600', color: colors.danger },
  row: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, gap: 10 },
  rowProblem: { borderColor: colors.danger, borderWidth: 1.5 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  total: { fontSize: 15, fontWeight: '700', color: colors.text },
  input: { height: 44, minWidth: 56, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.card, paddingHorizontal: 8, fontSize: 16, textAlign: 'center', color: colors.text },
  totalInput: { width: 72 },
  absentBtn: { height: 40, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, justifyContent: 'center' },
  absentOn: { backgroundColor: colors.warning, borderColor: colors.warning },
  absentText: { fontSize: 13, fontWeight: '600', color: colors.text },
  qWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  qCell: { gap: 2, width: 64 },
  qLabel: { fontSize: 11, color: colors.textMuted, textAlign: 'center' },
  savedBox: { backgroundColor: colors.primaryTint, borderRadius: 14, padding: 14 },
  savedText: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
