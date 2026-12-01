import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field } from '@/components/ui';
import { colors } from '@/constants/colors';
import { isValidDate, parseNumber } from '@/lib/numbers';
import { loadPaper, updatePaper, type PaperDetail } from '@/lib/papers';
import { TASK_TYPES, type TaskType } from '@/lib/studio';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180];
const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}` : `${m / 60} hour${m > 60 ? 's' : ''}`);

export default function PaperDetails() {
  const { paperId } = useLocalSearchParams<{ paperId: string }>();
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('test');
  const [marks, setMarks] = useState('');
  const [duration, setDuration] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paperId) return;
    loadPaper(paperId)
      .then((p) => {
        setPaper(p);
        setTitle(p.title);
        setType(p.type);
        setMarks(String(p.targetMarks));
        setDuration(p.durationMinutes);
        setDate(p.date ?? '');
        setInstructions(p.instructions ?? '');
      })
      .catch((e) => setError(e.message));
  }, [paperId]);

  async function save() {
    if (!paper) return;
    setError(null);
    const m = parseNumber(marks);
    if (!title.trim()) return setError('Give the paper a title.');
    if (m === null || m <= 0) return setError('Enter the total marks.');
    if (date && !isValidDate(date)) return setError('Enter the date as YYYY-MM-DD.');
    setSaving(true);
    try {
      await updatePaper(paper.id, { title, type, targetMarks: m, durationMinutes: duration, date: date || null, instructions });
      router.back();
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  }

  if (!paper) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Paper details" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="Paper details" subtitle={paper.subjectGrade} />
        <Field label="Title" value={title} onChangeText={setTitle} />
        <SectionTitle>Type</SectionTitle>
        <View style={styles.wrap}>
          {TASK_TYPES.map((t) => (
            <Chip key={t.value} label={t.label} selected={type === t.value} onPress={() => setType(t.value)} />
          ))}
        </View>
        <Field label="Total marks" value={marks} onChangeText={setMarks} keyboardType="decimal-pad" />
        <SectionTitle>Time</SectionTitle>
        <View style={styles.wrap}>
          {DURATIONS.map((m) => (
            <Chip key={m} label={durLabel(m)} selected={duration === m} onPress={() => setDuration(duration === m ? null : m)} />
          ))}
        </View>
        <Field label="Date written (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCapitalize="none" />
        <SectionTitle>Instructions on the paper</SectionTitle>
        <TextInput
          multiline
          value={instructions}
          onChangeText={setInstructions}
          placeholder={'e.g. Answer all the questions.\nShow all working.\nCalculators may be used.'}
          placeholderTextColor={colors.textMuted}
          style={styles.box}
          textAlignVertical="top"
        />
        {error && <ErrorText>{error}</ErrorText>}
        <Button title="Save" onPress={save} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { minHeight: 110, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 12, padding: 12, fontSize: 16, lineHeight: 22, color: colors.text, backgroundColor: colors.card },
});
