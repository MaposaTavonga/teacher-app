import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, Pill, SectionTitle, Stat } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { removeLearner } from '@/lib/classes';
import { prettyDate } from '@/lib/dates';
import {
  decideRequest,
  requestReason,
  loadClassJoining,
  printClassPoster,
  resetClassCode,
  restoreLearner,
  setClassJoining,
  shareClassCode,
  type ClassJoining,
  type RosterRow,
} from '@/lib/family';

type Filter = 'all' | 'no_parent';

export default function ClassCodeScreen() {
  const { classId, className = 'Class' } = useLocalSearchParams<{ classId: string; className?: string }>();
  const [data, setData] = useState<ClassJoining | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setData(await loadClassJoining(classId));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [classId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  function confirmNewCode() {
    Alert.alert('Make a new class code?', 'The old code stops working. Learners already in the class stay in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'New code', style: 'destructive', onPress: () => run('reset', () => resetClassCode(classId!)) },
    ]);
  }

  function confirmRemove(r: RosterRow) {
    Alert.alert(`Remove ${r.name}?`, "They leave this class and can't rejoin with the class code. You can undo this below.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(`rm:${r.learnerId}`, () => removeLearner(classId!, r.learnerId)) },
    ]);
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Class code" subtitle={className} />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const total = data.rows.length;
  const rows = filter === 'all' ? data.rows : data.rows.filter((r) => r.parentsJoined === 0);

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
        <BackHeader title="Class code" subtitle={className} />

        <View style={[styles.codeCard, !data.open && { opacity: 0.55 }]}>
          <Text style={styles.codeLabel}>{data.open ? 'LEARNERS JOIN WITH' : 'JOINING IS OFF'}</Text>
          <Text style={styles.code} selectable>
            {data.code}
          </Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button title="Share" onPress={() => shareClassCode(className, data.code).catch((e) => setError(e.message))} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Print poster" variant="secondary" loading={busy === 'print'} onPress={() => run('print', () => printClassPoster(className, data.code))} />
            </View>
          </View>
        </View>

        <Card>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Allow learners to join</Text>
              <Text style={styles.hint}>Turn off once everyone is in, so nobody else can join.</Text>
            </View>
            <Switch
              value={data.open}
              disabled={busy === 'open'}
              onValueChange={(v) => run('open', () => setClassJoining(classId!, v))}
              trackColor={{ true: colors.primary }}
            />
          </View>
          <Pressable accessibilityRole="button" onPress={confirmNewCode} style={styles.linkRow}>
            <Ionicons name="refresh" size={18} color={colors.primary} />
            <Text style={styles.link}>{busy === 'reset' ? 'Making a new code…' : 'Make a new code (if it was shared too widely)'}</Text>
          </Pressable>
        </Card>

        <View style={styles.row}>
          <Stat value={String(total)} label="In class" />
          <Stat value={`${data.parentsJoined}/${total}`} label="Parents joined" tone={total > 0 && data.parentsJoined === total ? 'good' : 'plain'} />
          <Stat value={String(data.requests.length)} label="Parents waiting" tone={data.requests.length ? 'warn' : 'plain'} />
        </View>

        {error && <ErrorText>{error}</ErrorText>}

        {data.requests.length > 0 && (
          <>
            <SectionTitle>Parents waiting for you · {data.requests.length}</SectionTitle>
            <Muted>Approve only if you know they are this learner's parent or guardian.</Muted>
            {data.requests.map((r) => (
              <Card key={r.id}>
                <Text style={styles.cardTitle}>{r.fullName}</Text>
                <Text style={styles.hint}>
                  {r.relationship ? `${r.relationship} of ` : 'Parent of '}
                  {r.learnerName}
                  {r.phone ? ` · +${r.phone}` : ''} · {prettyDate(r.createdAt.slice(0, 10))}
                </Text>
                <Text style={styles.hint}>{requestReason(r)}</Text>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Button title="Decline" variant="secondary" loading={busy === `no:${r.id}`} onPress={() => run(`no:${r.id}`, () => decideRequest(r.id, false))} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Approve" loading={busy === `yes:${r.id}`} onPress={() => run(`yes:${r.id}`, () => decideRequest(r.id, true))} />
                  </View>
                </View>
              </Card>
            ))}
          </>
        )}

        <SectionTitle>Learners in this class</SectionTitle>
        <Muted>Check everyone belongs here. Remove anyone who doesn't.</Muted>
        <View style={styles.wrap}>
          <Chip label={`All ${total}`} selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`No parent yet · ${total - data.parentsJoined}`} selected={filter === 'no_parent'} onPress={() => setFilter('no_parent')} />
        </View>

        <Card style={{ paddingVertical: 4 }}>
          {total === 0 && <Muted>Nobody has joined yet. Share the class code with your learners.</Muted>}
          {total > 0 && rows.length === 0 && <Muted>Every learner has a parent joined.</Muted>}
          {rows.map((r, i) => (
            <View key={r.learnerId} style={[styles.learner, i > 0 && styles.divider]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: r.learnerId } })}
                style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{r.name}</Text>
                <View style={styles.wrap}>
                  {r.parentsJoined > 0 ? (
                    <Pill text={r.parentsJoined > 1 ? `${r.parentsJoined} parents joined` : 'Parent joined'} tone="good" />
                  ) : (
                    <Pill text="No parent yet" tone="plain" />
                  )}
                  {r.pending > 0 && <Pill text="Parent waiting" tone="warn" />}
                  {!r.hasAccount && <Pill text="Added by you" tone="info" />}
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${r.name}`}
                onPress={() => confirmRemove(r)}
                disabled={busy === `rm:${r.learnerId}`}
                style={styles.iconBtn}>
                {busy === `rm:${r.learnerId}` ? (
                  <ActivityIndicator color={colors.textMuted} />
                ) : (
                  <Ionicons name="person-remove-outline" size={20} color={colors.textMuted} />
                )}
              </Pressable>
            </View>
          ))}
        </Card>

        {data.removed.length > 0 && (
          <>
            <SectionTitle>Removed · {data.removed.length}</SectionTitle>
            <Card style={{ paddingVertical: 4 }}>
              {data.removed.map((r, i) => (
                <View key={r.learnerId} style={[styles.learner, i > 0 && styles.divider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{r.name}</Text>
                    {r.removedOn && <Text style={styles.hint}>Removed {prettyDate(r.removedOn)}</Text>}
                  </View>
                  <Button title="Undo" variant="secondary" loading={busy === `undo:${r.learnerId}`} onPress={() => run(`undo:${r.learnerId}`, () => restoreLearner(classId!, r.learnerId))} />
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  row: { flexDirection: 'row', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  codeCard: { backgroundColor: colors.primaryTint, borderRadius: 18, padding: 18, gap: 10, alignItems: 'stretch' },
  codeLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.primaryDark, textAlign: 'center' },
  code: {
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.primaryDark,
    textAlign: 'center',
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary, flex: 1 },
  learner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
