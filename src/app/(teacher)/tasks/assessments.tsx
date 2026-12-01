import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Chip, Pill, ProgressBar } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { prettyDate } from '@/lib/dates';
import { listAssessments, typeLabel, type AssessmentSummary } from '@/lib/studio';

type Filter = 'all' | 'needs' | 'done';

export default function AssessmentsWorkspace() {
  const [items, setItems] = useState<AssessmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = useLocalSearchParams<{ filter?: Filter }>();
  const [filter, setFilter] = useState<Filter>(params.filter ?? 'all');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await listAssessments());
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const isDone = (a: AssessmentSummary) => a.classes.length > 0 && a.classes.every((c) => c.enrolled > 0 && c.captured >= c.enrolled);
  const shown = useMemo(
    () => (items ?? []).filter((a) => filter === 'all' || (filter === 'done' ? isDone(a) : !isDone(a))),
    [items, filter]
  );
  const needsCount = (items ?? []).filter((a) => !isDone(a)).length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }>
        <BackHeader title="Assessments" subtitle="Create, capture marks and manage results" />

        <Button title="New assessment" onPress={() => router.push('/tasks/new')} />

        <View style={styles.filters}>
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`Needs marks · ${needsCount}`} selected={filter === 'needs'} onPress={() => setFilter('needs')} />
          <Chip label="Captured" selected={filter === 'done'} onPress={() => setFilter('done')} />
        </View>

        {error && <ErrorText>{error}</ErrorText>}
        {!items && !error && <ActivityIndicator color={colors.primary} />}
        {items && items.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Set your first assessment</Text>
            <Muted>Classwork, a test or an exam. Add the questions and their topics to see which topics learners struggle with.</Muted>
          </View>
        )}
        {items && items.length > 0 && shown.length === 0 && <Muted>Nothing here.</Muted>}

        {shown.map((a) => {
          const done = isDone(a);
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/tasks/[assessmentId]', params: { assessmentId: a.id } })}
              style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.cardTitle}>{a.title}</Text>
                  <Text style={styles.cardSub}>
                    {typeLabel(a.type)} · {prettyDate(a.date)} · {a.totalMarks} marks
                  </Text>
                </View>
                <Pill text={done ? 'Captured' : 'Needs marks'} tone={done ? 'good' : 'warn'} />
              </View>
              {a.classes.map((c) => (
                <View key={c.taskId} style={{ gap: 4 }}>
                  <View style={styles.classRow}>
                    <Text style={styles.className}>{c.className}</Text>
                    <Text style={styles.classCount}>
                      {c.captured} of {c.enrolled}
                    </Text>
                  </View>
                  <ProgressBar done={c.captured} total={c.enrolled} />
                </View>
              ))}
              <View style={styles.open}>
                <Text style={styles.openText}>Open</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.primary} />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  kicker: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, color: colors.primary },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: -8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 16, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted },
  classRow: { flexDirection: 'row', justifyContent: 'space-between' },
  className: { fontSize: 14, fontWeight: '600', color: colors.text },
  classCount: { fontSize: 13, color: colors.textMuted },
  open: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  openText: { fontSize: 14, fontWeight: '600', color: colors.primary },
});
