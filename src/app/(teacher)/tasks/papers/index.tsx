import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Pill, ProgressBar, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { listPapers, type PaperSummary } from '@/lib/papers';

export default function PapersList() {
  const [papers, setPapers] = useState<PaperSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      listPapers()
        .then(setPapers)
        .catch((e) => setError(e.message));
    }, [])
  );

  const drafts = papers?.filter((p) => p.status === 'draft') ?? [];
  const done = papers?.filter((p) => p.status === 'published') ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title="Set a paper" subtitle="Questions, marks, memo and CAPS balance" />
        <Button title="+ New paper" onPress={() => router.push('/tasks/papers/new')} />
        {error && <ErrorText>{error}</ErrorText>}
        {!papers && !error && <ActivityIndicator color={colors.primary} />}
        {papers?.length === 0 && <Muted>No papers yet. Start one, and every question you write goes into your question bank.</Muted>}

        {drafts.length > 0 && <SectionTitle>Drafting · {drafts.length}</SectionTitle>}
        {drafts.map((p) => (
          <Row key={p.id} p={p} />
        ))}
        {done.length > 0 && <SectionTitle>Used as assessments · {done.length}</SectionTitle>}
        {done.map((p) => (
          <Row key={p.id} p={p} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ p }: { p: PaperSummary }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/tasks/papers/[paperId]', params: { paperId: p.id } })}
      style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>{p.title}</Text>
        <Pill text={p.status === 'draft' ? 'Drafting' : 'Assessment'} tone={p.status === 'draft' ? 'plain' : 'good'} />
      </View>
      <Text style={styles.sub}>
        {p.subjectGrade} · {p.allocated} of {p.targetMarks} marks set · {p.questions} question{p.questions === 1 ? '' : 's'}
      </Text>
      <ProgressBar done={Math.min(p.allocated, p.targetMarks)} total={p.targetMarks} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 8 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, flexShrink: 1 },
  sub: { fontSize: 13, color: colors.textMuted },
});
