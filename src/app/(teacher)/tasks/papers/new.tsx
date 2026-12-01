import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { addDays, todayLocal } from '@/lib/dates';
import { isValidDate, parseNumber } from '@/lib/numbers';
import { createPaper } from '@/lib/papers';
import { loadCreateOptions, TASK_TYPES, type ClassOption, type TaskType } from '@/lib/studio';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180];
const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}` : `${m / 60} hour${m > 60 ? 's' : ''}`);

export default function NewPaper() {
  // Optional prefill, e.g. "Create check quiz" from Class overview.
  const params = useLocalSearchParams<{ classId?: string; title?: string; marks?: string; type?: string; topicId?: string }>();
  const today = todayLocal();
  const [classes, setClasses] = useState<ClassOption[] | null>(null);
  const [picked, setPicked] = useState<string[]>(params.classId ? [params.classId] : []);
  const [title, setTitle] = useState(params.title ?? '');
  const [type, setType] = useState<TaskType>((params.type as TaskType) ?? 'test');
  const [marks, setMarks] = useState(params.marks ?? '50');
  const [duration, setDuration] = useState<number | null>(params.marks && Number(params.marks) <= 10 ? 15 : 60);
  const [date, setDate] = useState(addDays(today, 7));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadCreateOptions(today)
      .then((o) => setClasses(o.classes))
      .catch((e) => setError(e.message));
  }, [today]);

  const first = classes?.find((c) => c.id === picked[0]);
  const compatible = (c: ClassOption) => !first || (c.subjectId === first.subjectId && c.grade === first.grade);

  function toggle(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function save() {
    setError(null);
    const total = parseNumber(marks);
    if (!picked.length) return setError('Choose the class (or classes) this paper is for.');
    if (!title.trim()) return setError('Give the paper a title.');
    if (total === null || total <= 0) return setError('Enter the total marks.');
    if (date && !isValidDate(date)) return setError('Enter the date as YYYY-MM-DD.');
    setSaving(true);
    try {
      const id = await createPaper({ classIds: picked, title, type, targetMarks: total, durationMinutes: duration, date: date || null });
      router.replace({ pathname: '/tasks/papers/[paperId]', params: { paperId: id, ...(params.topicId ? { topicId: params.topicId } : {}) } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="New paper" subtitle="You can change all of this later" />

        <SectionTitle>Class</SectionTitle>
        {!classes && <ActivityIndicator color={colors.primary} />}
        <View style={styles.wrap}>
          {classes?.map((c) => (
            <Chip key={c.id} label={c.name} selected={picked.includes(c.id)} onPress={() => toggle(c.id)} disabled={!picked.includes(c.id) && !compatible(c)} />
          ))}
        </View>
        {first && <Muted>{first.subjectName} · {first.grade === 0 ? 'Grade R' : `Grade ${first.grade}`}. Other classes of the same subject and grade can write it too.</Muted>}

        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Term 4 test" />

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

        {error && <ErrorText>{error}</ErrorText>}
        <Button title="Start writing questions" onPress={save} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
