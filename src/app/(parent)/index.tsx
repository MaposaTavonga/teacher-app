import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChildSwitcher } from '@/components/child-switcher';
import { LearnerScreen, ls, Panel } from '@/components/learner-ui';
import { colors } from '@/constants/colors';
import { useLearner } from '@/lib/learner-context';
import { attendanceRate, loadAttendance, type Attendance } from '@/lib/parent';
import { useParent } from '@/lib/parent-context';
import { typeLabel } from '@/lib/studio';

const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });

export default function ParentHome() {
  const { kids, childId } = useParent();
  const { data } = useLearner();
  const [att, setAtt] = useState<Attendance | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!childId) return;
      loadAttendance(childId)
        .then(setAtt)
        .catch(() => setAtt(null));
    }, [childId])
  );

  const child = kids?.children.find((c) => c.id === childId);
  const first = child?.firstName ?? 'your child';

  if (kids && kids.children.length === 0) {
    return (
      <LearnerScreen kicker="PARENT" title="Hello">
        <ChildSwitcher />
        <Panel>
          <Text style={ls.cardTitle}>Your child will show here</Text>
          <Text style={ls.muted}>
            {kids.waiting.length
              ? 'As soon as the teacher confirms you, you will see marks, attendance and messages.'
              : "We couldn't find your child yet. Ask them to add your cellphone number in their app under Me → My parent's number. Then check again on the Me tab."}
          </Text>
        </Panel>
      </LearnerScreen>
    );
  }

  const latest = data?.results.find((r) => r.percent !== null || r.absent);
  const weak = data?.topics.filter((t) => t.percent < 50) ?? [];
  const rate = attendanceRate(att);

  return (
    <LearnerScreen kicker="PARENT" title={child ? `${first} at a glance` : 'Hello'}>
      <ChildSwitcher />
      {data && child && (
        <>
          {latest && (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/marks')}>
              <Panel tone="hero">
                <Text style={styles.heroKicker}>LATEST RESULT</Text>
                <Text style={styles.heroTitle}>{latest.title}</Text>
                <Text style={styles.heroSub}>
                  {latest.subject} · {niceDate(latest.date)}
                </Text>
                <View style={styles.heroRow}>
                  <Text style={styles.heroBig}>{latest.absent ? 'Absent' : `${Math.round(latest.percent!)}%`}</Text>
                  {latest.classAverage !== null && <Text style={styles.heroSub}>Class average {Math.round(latest.classAverage)}%</Text>}
                </View>
                <Text style={styles.heroLink}>All marks {'→'}</Text>
              </Panel>
            </Pressable>
          )}

          <Pressable accessibilityRole="button" onPress={() => router.navigate('/attendance')}>
            <Panel tone={att && att.absent >= 3 ? 'warn' : undefined}>
              <View style={ls.between}>
                <Text style={ls.cardTitle}>Attendance this term</Text>
                <Text style={[styles.big, att && att.absent >= 3 && { color: colors.accent }]}>{rate === null ? '—' : `${rate}%`}</Text>
              </View>
              <Text style={ls.muted}>
                {!att || att.present + att.absent + att.late === 0
                  ? 'No registers taken yet.'
                  : `${att.absent} lesson${att.absent === 1 ? '' : 's'} missed${att.late ? `, late ${att.late} time${att.late === 1 ? '' : 's'}` : ''}.`}
                {att?.absences[0]?.topic ? ` Last missed: ${att.absences[0].topic} (${niceDate(att.absences[0].date)}).` : ''}
              </Text>
            </Panel>
          </Pressable>

          {data.upcoming.length > 0 && (
            <>
              <Text style={ls.section}>Coming up</Text>
              <Panel>
                {data.upcoming.slice(0, 3).map((u, i) => (
                  <View key={`${u.title}${u.date}`} style={[{ paddingVertical: 6 }, i > 0 && ls.divider]}>
                    <Text style={ls.cardTitle}>{u.title}</Text>
                    <Text style={ls.muted}>
                      {u.subject} · {typeLabel(u.type)} · {niceDate(u.date)}
                    </Text>
                  </View>
                ))}
              </Panel>
            </>
          )}

          <Text style={ls.section}>How you can help</Text>
          <Panel>
            {weak.length === 0 && (
              <Text style={ls.muted}>
                {data.topics.length ? `${first} is at 50% or more in every topic so far. Encourage them to keep going.` : 'Tips show here once the teacher releases marks.'}
              </Text>
            )}
            {weak.slice(0, 3).map((t, i) => {
              const mats = data.materials.filter((m) => m.topicId === t.topicId).length;
              return (
                <View key={`${t.classId}:${t.topicId}`} style={[{ paddingVertical: 8, gap: 2 }, i > 0 && ls.divider]}>
                  <View style={ls.between}>
                    <Text style={[ls.cardTitle, { flex: 1 }]}>{t.topic}</Text>
                    <Text style={styles.weak}>{Math.round(t.percent)}%</Text>
                  </View>
                  <Text style={ls.muted}>
                    {t.missedLessons.length
                      ? `${first} missed ${t.missedLessons.length} lesson${t.missedLessons.length > 1 ? 's' : ''} on this. Ask them to copy the notes from a classmate.`
                      : mats
                        ? `The teacher shared ${mats} item${mats > 1 ? 's' : ''} for this topic. Ask ${first} to show you and work through it together.`
                        : `Ask ${first} to explain this topic to you; explaining helps them see what they don't understand yet.`}
                  </Text>
                </View>
              );
            })}
          </Panel>

          <Pressable accessibilityRole="button" onPress={() => router.push('/chat/new')} style={styles.message}>
            <Ionicons name="chatbubbles-outline" size={20} color={colors.primary} />
            <Text style={styles.messageText}>Message {first}'s teacher</Text>
          </Pressable>
        </>
      )}
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  heroKicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: '#CFE5DF' },
  heroTitle: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  heroSub: { fontSize: 13.5, color: '#D7EAE4' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  heroBig: { fontSize: 40, fontWeight: '800', color: '#FFFFFF' },
  heroLink: { fontSize: 14, fontWeight: '700', color: '#FFFFFF', marginTop: 4 },
  big: { fontSize: 26, fontWeight: '800', color: colors.text },
  weak: { fontSize: 16, fontWeight: '800', color: colors.accent },
  message: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.primary },
  messageText: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
