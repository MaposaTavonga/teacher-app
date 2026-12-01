import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Pill, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { addDays, todayLocal } from '@/lib/dates';
import { createPlan, KIND_LABELS, loadInsights, type InsightsData } from '@/lib/insights';
import { isValidDate } from '@/lib/numbers';
import { suggestPairs } from '@/lib/remedy-rules';

const ACTIONS = ['catch_up_pack', 're_teach', 'informal_task', 'materials', 'individual_support'];

export default function NewPlan() {
  const { classId, topicId } = useLocalSearchParams<{ classId: string; topicId: string }>();
  const today = todayLocal();
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actions, setActions] = useState<Set<string>>(new Set());
  const [partners, setPartners] = useState(true);
  const [removedPairs, setRemovedPairs] = useState<Set<string>>(new Set());
  const [followUp, setFollowUp] = useState(addDays(today, 7));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadInsights(today, classId)
      .then((d) => {
        setData(d);
        // Preselect everyone who needs focus, and the actions that fit their gaps.
        const focus = d.learners.filter((l) => (d.cells[l.id] ?? []).some((c) => c.topicId === topicId && c.gap));
        setSelected(new Set(focus.map((l) => l.id)));
        const gaps = focus.map((l) => d.cells[l.id].find((c) => c.topicId === topicId)!.gap);
        const pre = new Set<string>();
        if (gaps.includes('missed_lessons')) pre.add('catch_up_pack');
        if (gaps.includes('struggled')) pre.add('re_teach');
        setActions(pre);
      })
      .catch((e) => setError(e.message));
  }, [today, classId, topicId]);

  const cellFor = (learnerId: string) => data?.cells[learnerId]?.find((c) => c.topicId === topicId) ?? null;
  const candidates = data ? data.learners.filter((l) => cellFor(l.id)?.gap) : [];
  const others = data ? data.learners.filter((l) => cellFor(l.id) && !cellFor(l.id)!.gap) : [];
  const topicName = data?.topics.find((t) => t.topicId === topicId)?.topicName ?? 'Topic';
  const nameOf = (id: string) => data?.learners.find((l) => l.id === id)?.name ?? 'Learner';
  const topicOf = (id: string | null) => (id ? data?.topics.find((t) => t.topicId === id)?.topicName ?? 'another topic' : null);

  const pairs = useMemo(() => {
    if (!data || !partners || !topicId) return [];
    return suggestPairs(topicId, [...selected], data.scores).filter((p) => !removedPairs.has(`${p.helperId}:${p.learnerId}`));
  }, [data, partners, selected, topicId, removedPairs]);

  function toggle(set: Set<string>, value: string, update: (s: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    update(next);
  }

  async function save() {
    if (!data || !classId || !topicId) return;
    setError(null);
    if (selected.size === 0) return setError('Choose at least one learner.');
    const chosenActions = [...actions, ...(partners && pairs.length > 0 ? ['study_partners'] : [])];
    if (chosenActions.length === 0) return setError('Choose at least one action.');
    if (followUp && !isValidDate(followUp)) return setError('Enter the follow-up date as YYYY-MM-DD.');
    setSaving(true);
    try {
      const id = await createPlan({
        classId,
        topicId,
        learners: [...selected].map((id) => {
          const c = cellFor(id);
          return { learnerId: id, reason: c?.gap === 'missed_lessons' ? 'missed_lessons' : 'struggled', baseline: c?.percent ?? null };
        }),
        actions: chosenActions,
        followUp: followUp || null,
        note,
        pairs,
      });
      router.replace({ pathname: '/insights/plan/[planId]', params: { planId: id } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Support plan" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="Support plan" subtitle={topicName} />

        <SectionTitle>Who it's for</SectionTitle>
        <Card style={{ paddingVertical: 4 }}>
          {[...candidates, ...others].map((l, i) => {
            const c = cellFor(l.id)!;
            const on = selected.has(l.id);
            return (
              <Pressable
                key={l.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(selected, l.id, setSelected)}
                style={[styles.check, i > 0 && styles.divider]}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.primary : colors.textMuted} />
                <Text style={styles.checkText}>{l.name}</Text>
                {c.gap === 'missed_lessons' && <Pill text="Missed lessons" tone="info" />}
                <Text style={[styles.pct, !c.gap && { color: colors.primaryDark }]}>{c.percent}%</Text>
              </Pressable>
            );
          })}
        </Card>

        <SectionTitle>What you'll do</SectionTitle>
        <Card style={{ paddingVertical: 4 }}>
          {ACTIONS.map((a, i) => {
            const on = actions.has(a);
            return (
              <Pressable
                key={a}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(actions, a, setActions)}
                style={[styles.check, i > 0 && styles.divider]}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.primary : colors.textMuted} />
                <Text style={styles.checkText}>{KIND_LABELS[a]}</Text>
              </Pressable>
            );
          })}
        </Card>

        <Card>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Study partners</Text>
              <Text style={styles.hint}>Pairs a learner with a classmate strong in {topicName}. Where possible each helps the other with a different topic.</Text>
            </View>
            <Switch value={partners} onValueChange={setPartners} trackColor={{ true: colors.primary }} />
          </View>
          {partners && pairs.length === 0 && <Muted>No classmate scored {`70%+`} on this topic yet, so there are no partners to suggest.</Muted>}
          {partners &&
            pairs.map((p) => (
              <View key={`${p.helperId}:${p.learnerId}`} style={[styles.pair, styles.divider]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.pairNames}>
                    {nameOf(p.helperId)} {'⇄'} {nameOf(p.learnerId)}
                  </Text>
                  <Text style={styles.hint}>
                    {nameOf(p.helperId).split(' ')[0]} helps with {topicName}
                    {p.returnTopicId ? ` · ${nameOf(p.learnerId).split(' ')[0]} helps with ${topicOf(p.returnTopicId)}` : ''}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove this pair"
                  onPress={() => setRemovedPairs(new Set([...removedPairs, `${p.helperId}:${p.learnerId}`]))}
                  style={styles.iconBtn}>
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
          {partners && <Muted>Learners only see "your study partner", never marks or reasons.</Muted>}
        </Card>

        <Field label="Check progress on (YYYY-MM-DD)" value={followUp} onChangeText={setFollowUp} autoCapitalize="none" />
        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Tuesdays after school, Room 12" />

        {error && <ErrorText>{error}</ErrorText>}
        <Button title={`Start plan for ${selected.size} learner${selected.size === 1 ? '' : 's'}`} onPress={save} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6 },
  checkText: { flex: 1, fontSize: 15, color: colors.text },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  pct: { fontSize: 14, fontWeight: '700', color: colors.warning, minWidth: 48, textAlign: 'right' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10 },
  pairNames: { fontSize: 15, fontWeight: '600', color: colors.text },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
