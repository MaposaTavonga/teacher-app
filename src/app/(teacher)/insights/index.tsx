import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarRow, Card, Chip, Pill, SectionTitle, Stat } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { ChatButton } from '@/components/chat-button';
import { colors } from '@/constants/colors';
import { prettyDate, todayLocal } from '@/lib/dates';
import { loadInsights, type InsightsData } from '@/lib/insights';

type View_ = 'topics' | 'learners';

export default function InsightsHome() {
  const today = todayLocal();
  const [classId, setClassId] = useState<string | null>(null);
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View_>('topics');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await loadInsights(today, classId);
      setData(d);
      if (!classId && d.classId) setClassId(d.classId);
    } catch (e: any) {
      setError(e.message);
    }
  }, [today, classId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const focusLearners = data ? data.learners.filter((l) => (data.cells[l.id] ?? []).some((c) => c.gap)) : [];
  const activePlans = data?.plans.filter((p) => p.status === 'running' || p.status === 'planned') ?? [];
  const donePlans = data?.plans.filter((p) => p.status === 'completed') ?? [];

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
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>Insights</Text>
            <Text style={styles.title}>Topic map</Text>
          </View>
          <ChatButton />
        </View>
        <Muted>Every topic across all your assessments, and whether gaps come from missed lessons or from the topic itself.</Muted>

        {data && data.classes.length > 1 && (
          <View style={styles.wrap}>
            {data.classes.map((c) => (
              <Chip key={c.id} label={c.name} selected={c.id === classId} onPress={() => setClassId(c.id)} />
            ))}
          </View>
        )}

        {error && <ErrorText>{error}</ErrorText>}
        {!data && !error && <ActivityIndicator color={colors.primary} />}

        {data && data.classes.length === 0 && <Muted>You're not linked to any class yet.</Muted>}

        {data && data.classId && data.topics.length === 0 && (
          <Card>
            <Text style={styles.emptyTitle}>No topic data yet</Text>
            <Muted>
              Insights appear once marks are captured for an assessment whose questions are linked to topics. Create one in the Assessment Studio.
            </Muted>
            <Button title="Go to Assessment Studio" variant="secondary" onPress={() => router.navigate('/tasks')} />
          </Card>
        )}

        {data && data.topics.length > 0 && (
          <>
            <View style={styles.row}>
              <Stat value={String(data.topics.filter((t) => t.average !== null && t.average < 50).length)} label="Weak topics" tone="warn" />
              <Stat value={String(focusLearners.length)} label="Learners need focus" />
              <Stat value={String(activePlans.length)} label="Active plans" tone="good" />
            </View>

            <View style={styles.wrap}>
              <Chip label="By topic" selected={view === 'topics'} onPress={() => setView('topics')} />
              <Chip label="By learner" selected={view === 'learners'} onPress={() => setView('learners')} />
            </View>

            {view === 'topics' &&
              data.topics.map((t) => (
                <Pressable
                  key={t.topicId}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/insights/topic/[topicId]', params: { topicId: t.topicId, classId: data.classId! } })}
                  style={styles.topicCard}>
                  <BarRow label={t.topicName} value={t.average} sub={`${t.assessed} learners`} />
                  <View style={styles.topicFoot}>
                    {t.focus === 0 ? (
                      <Pill text="Nobody needs focus" tone="good" />
                    ) : (
                      <>
                        {t.missed > 0 && <Pill text={`${t.missed} missed lessons`} tone="info" />}
                        {t.struggled > 0 && <Pill text={`${t.struggled} struggling`} tone="warn" />}
                      </>
                    )}
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} style={{ marginLeft: 'auto' }} />
                  </View>
                </Pressable>
              ))}

            {view === 'learners' && (
              <Card style={{ paddingVertical: 4 }}>
                {focusLearners.length === 0 && <Muted>No learner needs focus on any topic.</Muted>}
                {focusLearners.map((l, i) => (
                  <Pressable
                    key={l.id}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: l.id } })}
                    style={[styles.learner, i > 0 && styles.divider]}>
                    <Text style={styles.learnerName}>{l.name}</Text>
                    <View style={styles.wrapSmall}>
                      {(data.cells[l.id] ?? [])
                        .filter((c) => c.gap)
                        .map((c) => (
                          <Pill
                            key={c.topicId}
                            text={`${c.topicName} ${c.percent}%${c.gap === 'missed_lessons' ? ' · missed lessons' : ''}`}
                            tone={c.gap === 'missed_lessons' ? 'info' : 'warn'}
                          />
                        ))}
                    </View>
                  </Pressable>
                ))}
              </Card>
            )}
          </>
        )}

        {data && data.classId && (
          <>
            <SectionTitle>Support plans</SectionTitle>
            {activePlans.length === 0 && <Muted>No active plans. Open a weak topic to start one.</Muted>}
            {activePlans.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/insights/plan/[planId]', params: { planId: p.id } })}
                style={styles.planCard}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.planTitle}>{p.topicName}</Text>
                  <Text style={styles.planSub}>
                    {p.learners} learner{p.learners === 1 ? '' : 's'} · started {prettyDate(p.startedOn)}
                    {p.followUp ? ` · check ${prettyDate(p.followUp)}` : ''}
                  </Text>
                </View>
                {p.followUp && p.followUp <= today ? <Pill text="Check now" tone="warn" /> : <Pill text="Running" tone="info" />}
              </Pressable>
            ))}
            {donePlans.length > 0 && (
              <Muted>
                {donePlans.length} completed plan{donePlans.length > 1 ? 's' : ''} ·{' '}
                {donePlans.reduce((n, p) => n + p.improved, 0)} learners improved
              </Muted>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  kicker: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, color: colors.primary },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: -6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wrapSmall: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  topicCard: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 10 },
  topicFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  learner: { paddingVertical: 10, gap: 6 },
  learnerName: { fontSize: 15, fontWeight: '600', color: colors.text },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  planCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  planTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  planSub: { fontSize: 13, color: colors.textMuted },
});
