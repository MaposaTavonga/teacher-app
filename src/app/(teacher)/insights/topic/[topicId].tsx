import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, SectionTitle, Stat } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { todayLocal } from '@/lib/dates';
import { loadInsights, type InsightsData } from '@/lib/insights';
import { REMEDY_RULES } from '@/lib/remedy-rules';

type Row = { id: string; name: string; percent: number; missed: number };

export default function TopicDetail() {
  const { topicId, classId } = useLocalSearchParams<{ topicId: string; classId: string }>();
  const today = todayLocal();
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadInsights(today, classId)
        .then(setData)
        .catch((e) => setError(e.message));
    }, [today, classId])
  );

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Topic" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const topic = data.topics.find((t) => t.topicId === topicId);
  const className = data.classes.find((c) => c.id === data.classId)?.name ?? '';
  const rows = (gap: 'missed_lessons' | 'struggled' | 'fine'): Row[] =>
    data.learners
      .map((l) => {
        const c = (data.cells[l.id] ?? []).find((x) => x.topicId === topicId);
        return c ? { id: l.id, name: l.name, percent: c.percent, missed: c.lessonsMissed, gap: c.gap ?? 'fine' } : null;
      })
      .filter((r): r is Row & { gap: string } => !!r && r.gap === gap)
      .sort((a, b) => a.percent - b.percent);

  const missed = rows('missed_lessons');
  const struggled = rows('struggled');
  const fine = rows('fine');
  const helpers = fine.filter((r) => r.percent >= REMEDY_RULES.strongPercent);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title={topic?.topicName ?? 'Topic'} subtitle={className} />

        <View style={styles.row}>
          <Stat value={topic?.average === null || !topic ? '—' : `${topic.average}%`} label="Class average" tone={topic && topic.average !== null && topic.average < 50 ? 'warn' : 'good'} />
          <Stat value={String(missed.length + struggled.length)} label="Need focus" />
          <Stat value={String(helpers.length)} label={`Strong (${REMEDY_RULES.strongPercent}%+)`} tone="good" />
        </View>

        <Group
          title="Missed the lessons"
          hint="Their gap comes from absence, so catch-up comes before re-teaching."
          rows={missed}
          showMissed
        />
        <Group title="Attended but struggled" hint="They were there for the lessons, so this topic needs re-teaching." rows={struggled} />

        {missed.length + struggled.length > 0 ? (
          <Button
            title="Start a support plan"
            onPress={() => router.push({ pathname: '/insights/plan/new', params: { classId: data.classId!, topicId: topicId! } })}
          />
        ) : (
          <Muted>Nobody needs focus on this topic.</Muted>
        )}

        <SectionTitle>Doing well</SectionTitle>
        {fine.length === 0 ? (
          <Muted>Nobody yet.</Muted>
        ) : (
          <Muted>
            {fine.length} learner{fine.length > 1 ? 's' : ''} at or above the pass mark
            {helpers.length > 0 ? `, ${helpers.length} strong enough to be study partners` : ''}.
          </Muted>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, hint, rows, showMissed }: { title: string; hint: string; rows: Row[]; showMissed?: boolean }) {
  if (rows.length === 0) return null;
  return (
    <>
      <SectionTitle>
        {title} · {rows.length}
      </SectionTitle>
      <Muted>{hint}</Muted>
      <Card style={{ paddingVertical: 4 }}>
        {rows.map((r, i) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: r.id } })}
            style={[styles.learner, i > 0 && styles.divider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.name}</Text>
              {showMissed && <Text style={styles.sub}>Missed {r.missed} lesson{r.missed === 1 ? '' : 's'} on this topic</Text>}
            </View>
            <Text style={styles.pct}>{r.percent}%</Text>
          </Pressable>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  row: { flexDirection: 'row', gap: 8 },
  learner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 48 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  pct: { fontSize: 15, fontWeight: '700', color: colors.warning },
});
