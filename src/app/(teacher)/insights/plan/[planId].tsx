import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, Pill, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { prettyDate, todayLocal } from '@/lib/dates';
import { KIND_LABELS, loadPlan, saveOutcomes, type PlanDetail } from '@/lib/insights';
import type { Outcome } from '@/lib/remedy-rules';

const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'improved', label: 'Improved' },
  { value: 'no_change', label: 'No change' },
  { value: 'declined', label: 'Declined' },
  { value: 'pending', label: 'Not yet' },
];

export default function PlanScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const today = todayLocal();
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [choices, setChoices] = useState<Record<string, Outcome>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'save' | 'complete' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!planId) return;
      loadPlan(planId)
        .then((p) => {
          setPlan(p);
          // Start from what's saved; otherwise from what the marks suggest.
          setChoices(Object.fromEntries(p.learners.map((l) => [l.learnerId, l.outcome !== 'pending' ? l.outcome : l.suggested])));
        })
        .catch((e) => setError(e.message));
    }, [planId])
  );

  async function save(complete: boolean) {
    if (!plan) return;
    setSaving(complete ? 'complete' : 'save');
    setError(null);
    try {
      await saveOutcomes(
        plan.id,
        plan.learners.map((l) => ({ learnerId: l.learnerId, outcome: choices[l.learnerId] ?? 'pending', after: l.after })),
        complete
      );
      setMessage(complete ? 'Plan completed.' : 'Outcomes saved.');
      setPlan(await loadPlan(plan.id));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(null);
    }
  }

  if (!plan) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Support plan" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const done = plan.status === 'completed';
  const measured = plan.learners.filter((l) => l.after !== null).length;
  const due = plan.followUp && plan.followUp <= today;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title={plan.topicName} subtitle={`${plan.className} · started ${prettyDate(plan.startedOn)}`} />

        <View style={styles.wrap}>
          <Pill text={done ? 'Completed' : due ? 'Time to check progress' : 'Running'} tone={done ? 'good' : due ? 'warn' : 'info'} />
          {plan.followUp && <Pill text={`Check ${prettyDate(plan.followUp)}`} tone="plain" />}
        </View>

        <SectionTitle>The plan</SectionTitle>
        <Card>
          {plan.actions.map((a) => (
            <Text key={a} style={styles.action}>
              {'•'} {KIND_LABELS[a] ?? a}
            </Text>
          ))}
          {plan.note && <Muted>{plan.note}</Muted>}
        </Card>

        {plan.pairs.length > 0 && (
          <>
            <SectionTitle>Study partners</SectionTitle>
            <Card>
              {plan.pairs.map((p, i) => (
                <View key={i} style={{ gap: 2 }}>
                  <Text style={styles.pairNames}>
                    {p.helper} {'⇄'} {p.learner}
                  </Text>
                  <Text style={styles.hint}>
                    {p.helper.split(' ')[0]} helps with {p.helperTopic}
                    {p.returnTopic ? ` · ${p.learner.split(' ')[0]} helps with ${p.returnTopic}` : ''}
                  </Text>
                </View>
              ))}
            </Card>
          </>
        )}

        <SectionTitle>Did it work?</SectionTitle>
        {measured === 0 ? (
          <Card>
            <Muted>
              No assessment on {plan.topicName} since the plan started. Set a short task on this topic and capture the marks: the before and after appear here automatically.
            </Muted>
            {!done && <Button title="Set a short task" variant="secondary" onPress={() => router.navigate('/tasks/new')} />}
          </Card>
        ) : (
          <Muted>Before = their score when the plan started. After = their latest score on {plan.topicName} since then.</Muted>
        )}

        {plan.learners.map((l) => {
          const change = l.before !== null && l.after !== null ? Math.round((l.after - l.before) * 10) / 10 : null;
          return (
            <Card key={l.learnerId}>
              <View style={styles.learnerHead}>
                <Text style={styles.name}>{l.name}</Text>
                {l.reason === 'missed_lessons' && <Pill text="Missed lessons" tone="info" />}
              </View>
              <Text style={styles.scores}>
                {l.before ?? '—'}% {'→'} {l.after === null ? 'not assessed yet' : `${l.after}%`}
                {change !== null && (
                  <Text style={{ color: change >= 0 ? colors.primaryDark : colors.warning }}>
                    {'  '}
                    {change >= 0 ? '+' : ''}
                    {change}
                  </Text>
                )}
              </Text>
              <View style={styles.wrap}>
                {OUTCOMES.map((o) => (
                  <Chip
                    key={o.value}
                    label={o.label}
                    selected={choices[l.learnerId] === o.value}
                    disabled={done}
                    onPress={() => setChoices({ ...choices, [l.learnerId]: o.value })}
                  />
                ))}
              </View>
            </Card>
          );
        })}

        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}
        {!done && (
          <>
            <Button title="Save outcomes" variant="secondary" onPress={() => save(false)} loading={saving === 'save'} />
            <Button title="Complete plan" onPress={() => save(true)} loading={saving === 'complete'} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { fontSize: 15, color: colors.text },
  pairNames: { fontSize: 15, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted },
  learnerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  scores: { fontSize: 15, fontWeight: '600', color: colors.text },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
