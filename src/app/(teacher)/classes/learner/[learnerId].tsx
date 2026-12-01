import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { loadLearnerProfile, type LearnerProfile } from '@/lib/classes';
import { prettyDate } from '@/lib/dates';
import { decideRequest, loadLearnerFamily, requestReason, type LearnerFamily } from '@/lib/family';

export default function LearnerScreen() {
  const { learnerId } = useLocalSearchParams<{ learnerId: string }>();
  const [p, setP] = useState<LearnerProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [family, setFamily] = useState<LearnerFamily | null>(null);
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);

  const loadFamily = useCallback((id: string, name: string) => {
    loadLearnerFamily(id, name)
      .then((f) => {
        setFamily(f);
        setFamilyError(null);
      })
      .catch((e) => setFamilyError(e.message));
  }, []);

  async function decide(requestId: string, approve: boolean) {
    if (!p) return;
    setDeciding(`${approve ? 'yes' : 'no'}:${requestId}`);
    try {
      await decideRequest(requestId, approve);
      loadFamily(p.id, p.name);
    } catch (e: any) {
      setFamilyError(e.message);
    } finally {
      setDeciding(null);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!learnerId) return;
      loadLearnerProfile(learnerId)
        .then((data) => {
          setP(data);
          setError(null);
          loadFamily(data.id, data.name);
        })
        .catch((e) => setError(e.message));
    }, [learnerId, loadFamily])
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader
          title={p?.name ?? 'Learner'}
          subtitle={p ? [p.learnerNumber, ...p.classNames].filter(Boolean).join(' · ') : undefined}
        />
        {error && <ErrorText>{error}</ErrorText>}
        {!p && !error && <ActivityIndicator color={colors.primary} />}

        {p && (
          <>
            {/* Attendance summary */}
            <Text style={styles.section}>Attendance this year</Text>
            <View style={styles.stats}>
              <Stat value={p.present} label="Present" />
              <Stat value={p.absent} label="Absent" warn={p.absent > 0} />
              <Stat value={p.late} label="Late" />
            </View>

            {/* Topics missed while absent */}
            {p.missedTopics.length > 0 && (
              <View style={styles.missedCard}>
                <Text style={styles.missedTitle}>Topics missed while absent</Text>
                {p.missedTopics.map((t) => (
                  <Text key={t} style={styles.missedItem}>
                    {'•'} {t}
                  </Text>
                ))}
              </View>
            )}

            {/* Recent absences / lates */}
            <Text style={styles.section}>Recent absences and lates</Text>
            {p.recent.length === 0 ? (
              <Muted>None recorded.</Muted>
            ) : (
              <View style={styles.list}>
                {p.recent.map((e, i) => (
                  <View key={`${e.date}-${e.period}-${i}`} style={[styles.listRow, i > 0 && styles.divider]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>
                        {prettyDate(e.date)}
                        {e.period ? ` · Period ${e.period}` : ''}
                      </Text>
                      <Text style={styles.rowSub}>{e.topic ? `${e.className} · ${e.topic}` : e.className}</Text>
                    </View>
                    <View style={[styles.badge, { backgroundColor: e.status === 'absent' ? colors.warningTint : colors.infoTint }]}>
                      <Text style={[styles.badgeText, { color: e.status === 'absent' ? colors.warning : colors.info }]}>
                        {e.status === 'absent' ? 'Absent' : 'Late'}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Family: who has joined with the learner code */}
            <Text style={styles.section}>Family</Text>
            {familyError && <ErrorText>{familyError}</ErrorText>}
            {!family && !familyError && <ActivityIndicator color={colors.primary} />}
            {family && (
              <View style={styles.list}>
                <View style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>Parent</Text>
                    {family.parents.length === 0 ? (
                      <Text style={styles.rowSub}>Not joined yet</Text>
                    ) : (
                      family.parents.map((g) => (
                        <Text key={g.name} style={styles.rowSub}>
                          {g.name}
                          {g.relationship ? ` (${g.relationship})` : ''}
                          {g.joinedAt ? ` · joined ${prettyDate(g.joinedAt.slice(0, 10))}` : ''}
                        </Text>
                      ))
                    )}
                  </View>
                  <View style={[styles.badge, { backgroundColor: family.parents.length ? colors.primaryTint : '#EEF0EC' }]}>
                    <Text style={[styles.badgeText, { color: family.parents.length ? colors.primaryDark : colors.textMuted }]}>
                      {family.parents.length ? 'Joined' : 'Not joined'}
                    </Text>
                  </View>
                </View>
                <View style={[styles.listRow, styles.divider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>Learner</Text>
                    <Text style={styles.rowSub}>
                      {family.learnerJoined
                        ? `Joined${family.learnerJoinedAt ? ` ${prettyDate(family.learnerJoinedAt.slice(0, 10))}` : ''}`
                        : 'Added by the teacher, no account yet'}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: family.learnerJoined ? colors.primaryTint : '#EEF0EC' }]}>
                    <Text style={[styles.badgeText, { color: family.learnerJoined ? colors.primaryDark : colors.textMuted }]}>
                      {family.learnerJoined ? 'Joined' : 'Not joined'}
                    </Text>
                  </View>
                </View>
                <View style={[styles.listRow, styles.divider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>Parent code</Text>
                    <Text style={styles.code}>{family.code ?? 'Created when the learner joins'}</Text>
                  </View>
                </View>
              </View>
            )}
            {family?.requests.map((r) => (
              <View key={r.id} style={styles.requestCard}>
                <Text style={styles.requestTitle}>{r.fullName} wants to follow this learner</Text>
                <Text style={styles.rowSub}>
                  {r.relationship ? `Says they are the ${r.relationship}` : 'Relationship not given'}
                  {r.phone ? ` · +${r.phone}` : ''}. {requestReason(r)}
                </Text>
                <View style={styles.stats}>
                  <View style={{ flex: 1 }}>
                    <Button title="Decline" variant="secondary" loading={deciding === `no:${r.id}`} onPress={() => decide(r.id, false)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Approve" loading={deciding === `yes:${r.id}`} onPress={() => decide(r.id, true)} />
                  </View>
                </View>
              </View>
            ))}

            {/* Marks */}
            <Text style={styles.section}>Marks</Text>
            {p.results.length === 0 ? (
              <Muted>No marks captured yet. They'll appear here once tasks are marked.</Muted>
            ) : (
              <View style={styles.list}>
                {p.results.map((r, i) => (
                  <View key={`${r.title}-${r.date}`} style={[styles.listRow, i > 0 && styles.divider]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{r.title}</Text>
                      <Text style={styles.rowSub}>{r.date}</Text>
                    </View>
                    <Text style={styles.mark}>
                      {r.absent ? 'Absent' : r.mark === null ? '—' : `${Math.round((100 * r.mark) / r.total)}%`}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ value, label, warn }: { value: number; label: string; warn?: boolean }) {
  return (
    <View style={[styles.stat, warn && { backgroundColor: colors.warningTint, borderColor: colors.warningTint }]}>
      <Text style={[styles.statValue, warn && { color: colors.warning }]}>{value}</Text>
      <Text style={[styles.statLabel, warn && { color: colors.warning }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12 },
  statValue: { fontSize: 22, fontWeight: '700', color: colors.text },
  statLabel: { fontSize: 12, color: colors.textMuted },
  missedCard: { backgroundColor: colors.warningTint, borderRadius: 14, padding: 14, gap: 4 },
  missedTitle: { fontSize: 14, fontWeight: '700', color: colors.warning },
  missedItem: { fontSize: 14, color: '#5C2A05' },
  list: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  rowSub: { fontSize: 12, color: colors.textMuted },
  badge: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  code: { fontSize: 16, fontWeight: '700', letterSpacing: 1.5, color: colors.primaryDark, fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }) },
  requestCard: { backgroundColor: colors.warningTint, borderRadius: 14, padding: 14, gap: 8 },
  requestTitle: { fontSize: 15, fontWeight: '700', color: colors.warning },
  mark: { fontSize: 16, fontWeight: '700', color: colors.text },
});
