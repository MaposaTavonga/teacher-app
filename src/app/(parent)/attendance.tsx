import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChildSwitcher } from '@/components/child-switcher';
import { LearnerScreen, ls, Panel } from '@/components/learner-ui';
import { colors } from '@/constants/colors';
import { attendanceRate, loadAttendance, type Attendance } from '@/lib/parent';
import { useParent } from '@/lib/parent-context';

const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });

export default function ChildAttendance() {
  const { kids, childId } = useParent();
  const [att, setAtt] = useState<Attendance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = kids?.children.find((c) => c.id === childId)?.firstName ?? 'Your child';

  useFocusEffect(
    useCallback(() => {
      if (!childId) return;
      loadAttendance(childId)
        .then(setAtt)
        .catch((e) => setError(e.message));
    }, [childId])
  );

  const rate = attendanceRate(att);
  const total = att ? att.present + att.late + att.absent : 0;

  return (
    <LearnerScreen kicker="ATTENDANCE" title={`${first}'s attendance`} subtitle="The last three months, from the class registers.">
      <ChildSwitcher />
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {att && (
        <>
          <View style={styles.row}>
            <Stat value={rate === null ? '—' : `${rate}%`} label="Attended" />
            <Stat value={String(att.absent)} label="Missed" warn={att.absent >= 3} />
            <Stat value={String(att.late)} label="Late" />
          </View>
          {total === 0 && (
            <Panel>
              <Text style={ls.muted}>No registers taken yet.</Text>
            </Panel>
          )}
          {att.absences.length > 0 && (
            <>
              <Text style={ls.section}>Missed and late</Text>
              <Panel>
                {att.absences.map((a, i) => (
                  <View key={`${a.date}${a.className}${i}`} style={[styles.item, i > 0 && ls.divider]}>
                    <View style={{ flex: 1 }}>
                      <Text style={ls.cardTitle}>{niceDate(a.date)}</Text>
                      <Text style={ls.muted}>
                        {a.className}
                        {a.topic ? ` · ${a.topic}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.tag, a.status === 'absent' ? styles.absent : styles.late]}>{a.status === 'absent' ? 'Absent' : 'Late'}</Text>
                  </View>
                ))}
              </Panel>
              <Text style={ls.muted}>When {first} misses a lesson, ask them to copy the notes for that topic from a classmate.</Text>
            </>
          )}
        </>
      )}
    </LearnerScreen>
  );
}

function Stat({ value, label, warn }: { value: string; label: string; warn?: boolean }) {
  return (
    <View style={[styles.stat, warn && { backgroundColor: colors.accentTint, borderColor: '#F2D3B6' }]}>
      <Text style={[styles.statValue, warn && { color: colors.accent }]}>{value}</Text>
      <Text style={ls.muted}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 12 },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  tag: { fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  absent: { color: colors.accent, backgroundColor: colors.accentTint },
  late: { color: colors.info, backgroundColor: colors.infoTint },
});
