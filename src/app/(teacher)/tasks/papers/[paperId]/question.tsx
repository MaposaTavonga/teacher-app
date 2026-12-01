import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { parseNumber } from '@/lib/numbers';
import { deleteQuestion, loadPaper, saveQuestion, type PaperDetail } from '@/lib/papers';
import { sectionLetter } from '@/lib/paper-rules';

const MARKS = [1, 2, 3, 4, 5, 6, 8, 10];
// Characters maths teachers type a lot, which phone keyboards hide.
const SYMBOLS = ['²', '³', '√', '−', '×', '÷', '≤', '≥', '≠', 'π', '°', '½', '✓'];

export default function QuestionEditor() {
  const { paperId, sectionId, questionId, topicId: defaultTopic } = useLocalSearchParams<{ paperId: string; sectionId: string; questionId?: string; topicId?: string }>();
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [section, setSection] = useState(sectionId);
  const [text, setText] = useState('');
  const [marks, setMarks] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [topic, setTopic] = useState<string | null>(defaultTopic ?? null);
  const [memo, setMemo] = useState('');
  const [focus, setFocus] = useState<'text' | 'memo'>('text');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'save' | 'next' | null>(null);

  useEffect(() => {
    if (!paperId) return;
    loadPaper(paperId)
      .then((p) => {
        setPaper(p);
        const q = p.questions.find((x) => x.id === questionId);
        if (q) {
          setSection(q.sectionId);
          setText(q.text);
          setMarks(String(q.marks));
          setLevel(q.level);
          setTopic(q.topicId);
          setMemo(q.memo ?? '');
        } else if (!defaultTopic) {
          // New question: keep the topic of the last question in this section.
          const last = p.questions.filter((x) => x.sectionId === sectionId).sort((a, b) => b.position - a.position)[0];
          setTopic(last?.topicId ?? null);
        }
      })
      .catch((e) => setError(e.message));
  }, [paperId, questionId, sectionId, defaultTopic]);

  async function save(next: boolean) {
    if (!paper || !section) return;
    setError(null);
    const m = parseNumber(marks);
    if (!text.trim()) return setError('Write the question.');
    if (m === null || m <= 0) return setError('Give the question its marks.');
    setSaving(next ? 'next' : 'save');
    try {
      await saveQuestion(paper, section, { text, marks: m, level, topicId: topic, memo }, questionId);
      if (next) {
        setPaper(await loadPaper(paper.id));
        setText('');
        setMarks('');
        setMemo('');
      } else {
        router.back();
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(null);
    }
  }

  function remove() {
    if (!questionId) return;
    Alert.alert('Delete this question?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteQuestion(questionId).then(() => router.back()).catch((e) => setError(e.message)) },
    ]);
  }

  if (!paper) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Question" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const sections = [...paper.sections].sort((a, b) => a.position - b.position);
  const number = questionId ? paper.numbers.get(questionId) : undefined;
  const insert = (c: string) => (focus === 'text' ? setText((t) => t + c) : setMemo((t) => t + c));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title={number ? `Question ${number}` : 'New question'} subtitle={paper.title} />

        {sections.length > 1 && (
          <View style={styles.wrap}>
            {sections.map((s, i) => (
              <Chip key={s.id} label={`Section ${sectionLetter(i)}${s.title ? ` · ${s.title}` : ''}`} selected={section === s.id} onPress={() => setSection(s.id)} />
            ))}
          </View>
        )}

        <Text style={styles.label}>Question</Text>
        <TextInput
          multiline
          value={text}
          onChangeText={setText}
          onFocus={() => setFocus('text')}
          placeholder="e.g. Factorise fully: x² − 9x + 20"
          placeholderTextColor={colors.textMuted}
          style={styles.box}
          textAlignVertical="top"
        />
        <View style={styles.symbols}>
          {SYMBOLS.map((c) => (
            <Text key={c} onPress={() => insert(c)} style={styles.symbol} accessibilityRole="button" accessibilityLabel={`Insert ${c}`}>
              {c}
            </Text>
          ))}
        </View>

        <SectionTitle>Marks</SectionTitle>
        <View style={styles.wrap}>
          {MARKS.map((m) => (
            <Chip key={m} label={String(m)} selected={marks === String(m)} onPress={() => setMarks(String(m))} />
          ))}
          <TextInput value={MARKS.map(String).includes(marks) ? '' : marks} onChangeText={setMarks} placeholder="Other" keyboardType="decimal-pad" style={styles.other} placeholderTextColor={colors.textMuted} />
        </View>

        <SectionTitle>Cognitive level</SectionTitle>
        <View style={styles.wrap}>
          {paper.levels.map((l) => (
            <Chip key={l.level} label={`${l.short} · ${l.name}`} selected={level === l.level} onPress={() => setLevel(level === l.level ? null : l.level)} />
          ))}
        </View>

        <SectionTitle>CAPS topic</SectionTitle>
        {paper.topics.length === 0 ? (
          <Muted>No topics are loaded for {paper.subjectGrade} yet.</Muted>
        ) : (
          <View style={styles.wrap}>
            {paper.topics.map((t) => (
              <Chip key={t.id} label={t.name} selected={topic === t.id} onPress={() => setTopic(topic === t.id ? null : t.id)} />
            ))}
          </View>
        )}

        <Text style={styles.label}>Memo answer</Text>
        <TextInput
          multiline
          value={memo}
          onChangeText={setMemo}
          onFocus={() => setFocus('memo')}
          placeholder="Answer and where the marks go, e.g. (x − 4) ✓ (x − 5) ✓"
          placeholderTextColor={colors.textMuted}
          style={[styles.box, { minHeight: 90 }]}
          textAlignVertical="top"
        />

        {error && <ErrorText>{error}</ErrorText>}
        <Button title="Save" onPress={() => save(false)} loading={saving === 'save'} />
        {!questionId && <Button title="Save and add another" variant="secondary" onPress={() => save(true)} loading={saving === 'next'} />}
        {questionId && <Button title="Delete question" variant="secondary" onPress={remove} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  box: { minHeight: 110, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 12, padding: 12, fontSize: 16, lineHeight: 22, color: colors.text, backgroundColor: colors.card },
  symbols: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  symbol: { minWidth: 40, minHeight: 40, textAlign: 'center', textAlignVertical: 'center', lineHeight: 40, fontSize: 17, color: colors.text, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' },
  other: { minWidth: 80, minHeight: 40, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 999, paddingHorizontal: 14, fontSize: 15, color: colors.text, backgroundColor: colors.card },
});
