import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { todayLocal } from '@/lib/dates';
import { isValidDate, parseNumber, showNumber } from '@/lib/numbers';
import { createAssessment, loadCreateOptions, TASK_TYPES, type ClassOption, type TaskType, type Topic } from '@/lib/studio';

type QRow = { key: number; label: string; marks: string; topicId: string | null; picking: boolean };

export default function NewAssessment() {
  const today = todayLocal();
  const [options, setOptions] = useState<{ classes: ClassOption[]; topics: Topic[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('informal');
  const [classIds, setClassIds] = useState<string[]>([]);
  const [date, setDate] = useState(today);
  const [pass, setPass] = useState('50');
  const [total, setTotal] = useState('');
  const [useQuestions, setUseQuestions] = useState(true);
  const [rows, setRows] = useState<QRow[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadCreateOptions(today)
      .then((o) => {
        setOptions(o);
        if (o.classes.length === 1) setClassIds([o.classes[0].id]);
      })
      .catch((e) => setLoadError(e.message));
  }, [today]);

  const selected = options?.classes.filter((c) => classIds.includes(c.id)) ?? [];
  const first = selected[0] ?? null;
  // Only classes of the same subject and grade can share an assessment.
  const compatible = (c: ClassOption) => !first || (c.subjectId === first.subjectId && c.grade === first.grade);
  const topics = useMemo(
    () => (first && options ? options.topics.filter((t) => t.subjectId === first.subjectId && t.grade === first.grade) : []),
    [first, options]
  );
  const defaultTopicId = first?.weekTopic?.id ?? null;
  const topicName = (id: string | null) => topics.find((t) => t.id === id)?.name ?? 'No topic';

  const questionTotal = rows.reduce((sum, r) => {
    const n = parseNumber(r.marks);
    return sum + (n && n > 0 ? n : 0);
  }, 0);

  function toggleClass(id: string) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function addQuestion() {
    setRows((prev) => [...prev, { key: nextKey, label: `Q${prev.length + 1}`, marks: '', topicId: defaultTopicId, picking: false }]);
    setNextKey((k) => k + 1);
  }

  function updateRow(key: number, patch: Partial<QRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  // Start with one question once a class is chosen.
  useEffect(() => {
    if (useQuestions && rows.length === 0 && first) addQuestion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useQuestions, first?.id]);

  async function onCreate() {
    setError(null);
    if (!title.trim()) return setError('Give the assessment a name.');
    if (classIds.length === 0) return setError('Choose at least one class.');
    if (!isValidDate(date)) return setError('Enter the date as YYYY-MM-DD, e.g. 2026-11-20.');
    const passN = parseNumber(pass);
    if (passN === null || Number.isNaN(passN) || passN < 0 || passN > 100) return setError('The pass mark must be between 0 and 100%.');

    let totalN: number;
    const questions: { label: string; maxMarks: number; topicId: string | null }[] = [];
    if (useQuestions) {
      if (rows.length === 0) return setError('Add at least one question, or switch questions off.');
      const labels = new Set<string>();
      for (const r of rows) {
        const m = parseNumber(r.marks);
        const label = r.label.trim();
        if (!label) return setError('Every question needs a name, e.g. Q1.');
        if (labels.has(label.toLowerCase())) return setError(`Two questions are called ${label}.`);
        labels.add(label.toLowerCase());
        if (m === null || Number.isNaN(m) || m <= 0) return setError(`Enter the marks for ${label}.`);
        questions.push({ label, maxMarks: m, topicId: r.topicId });
      }
      totalN = questionTotal;
    } else {
      const t = parseNumber(total);
      if (t === null || Number.isNaN(t) || t <= 0) return setError('Enter the total marks.');
      totalN = t;
    }

    setSaving(true);
    try {
      const id = await createAssessment({ title: title.trim(), type, date, totalMarks: totalN, passPercent: passN, classIds, questions });
      router.replace({ pathname: '/tasks/[assessmentId]', params: { assessmentId: id } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (!options) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="New assessment" />
          {loadError ? <ErrorText>{loadError}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="New assessment" subtitle="Set it once for every class that writes it" />

        <Field label="Name" value={title} onChangeText={setTitle} placeholder="e.g. Probability test" />

        <SectionTitle>Type</SectionTitle>
        <View style={styles.wrap}>
          {TASK_TYPES.map((t) => (
            <Chip key={t.value} label={t.label} selected={type === t.value} onPress={() => setType(t.value)} />
          ))}
        </View>

        <SectionTitle>Classes writing it</SectionTitle>
        {options.classes.length === 0 ? (
          <Muted>You're not linked to any class yet.</Muted>
        ) : (
          <View style={styles.wrap}>
            {options.classes.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={classIds.includes(c.id)}
                disabled={!classIds.includes(c.id) && !compatible(c)}
                onPress={() => toggleClass(c.id)}
              />
            ))}
          </View>
        )}
        {first && <Text style={styles.hint}>Only {first.subjectName} Grade {first.grade} classes can be added.</Text>}

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" />
          </View>
          <View style={{ width: 110 }}>
            <Field label="Pass mark %" value={pass} onChangeText={setPass} keyboardType="decimal-pad" />
          </View>
        </View>

        <Card>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Add questions and topics</Text>
              <Text style={styles.hint}>Recommended: this is how the app finds which topics learners struggle with.</Text>
            </View>
            <Switch value={useQuestions} onValueChange={setUseQuestions} trackColor={{ true: colors.primary }} />
          </View>

          {useQuestions ? (
            <>
              {!first && <Muted>Choose a class first, so the right topics are available.</Muted>}
              {rows.map((r, i) => (
                <View key={r.key} style={styles.qBlock}>
                  <View style={styles.qRow}>
                    <TextInput
                      accessibilityLabel={`Question ${i + 1} name`}
                      value={r.label}
                      onChangeText={(v) => updateRow(r.key, { label: v })}
                      style={[styles.input, { width: 70 }]}
                    />
                    <TextInput
                      accessibilityLabel={`Marks for ${r.label}`}
                      value={r.marks}
                      onChangeText={(v) => updateRow(r.key, { marks: v })}
                      keyboardType="decimal-pad"
                      placeholder="Marks"
                      placeholderTextColor={colors.textMuted}
                      style={[styles.input, { width: 80 }]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Topic for ${r.label}: ${topicName(r.topicId)}`}
                      onPress={() => updateRow(r.key, { picking: !r.picking })}
                      style={styles.topicBtn}>
                      <Text style={styles.topicText} numberOfLines={1}>
                        {topicName(r.topicId)}
                      </Text>
                      <Ionicons name={r.picking ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${r.label}`}
                      onPress={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                      style={styles.remove}>
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                  {r.picking && (
                    <View style={styles.wrap}>
                      {topics.map((t) => (
                        <Chip key={t.id} label={t.name} selected={r.topicId === t.id} onPress={() => updateRow(r.key, { topicId: t.id, picking: false })} />
                      ))}
                      <Chip label="No topic" selected={r.topicId === null} onPress={() => updateRow(r.key, { topicId: null, picking: false })} />
                    </View>
                  )}
                </View>
              ))}
              <Pressable accessibilityRole="button" onPress={addQuestion} disabled={!first} style={[styles.addQ, !first && { opacity: 0.4 }]}>
                <Ionicons name="add" size={18} color={colors.primary} />
                <Text style={styles.addQText}>Add question</Text>
              </Pressable>
              <Text style={styles.totalLine}>Total: {showNumber(questionTotal)} marks</Text>
            </>
          ) : (
            <Field label="Total marks" value={total} onChangeText={setTotal} keyboardType="decimal-pad" placeholder="e.g. 50" />
          )}
        </Card>

        {error && <ErrorText>{error}</ErrorText>}
        <Button title="Create assessment" onPress={onCreate} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  twoCol: { flexDirection: 'row', gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  qBlock: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { height: 44, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.card, paddingHorizontal: 10, fontSize: 15, color: colors.text },
  topicBtn: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  topicText: { flex: 1, fontSize: 14, color: colors.text },
  remove: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  addQ: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  addQText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  totalLine: { fontSize: 15, fontWeight: '700', color: colors.text },
});
