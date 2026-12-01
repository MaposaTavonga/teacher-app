import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { JoinClassCard, LearnerScreen, ls, MaterialRow, Panel } from '@/components/learner-ui';
import { colors } from '@/constants/colors';
import { greeting } from '@/lib/dates';
import { useLearner } from '@/lib/learner-context';
import { typeLabel } from '@/lib/studio';

const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });

export default function LearnerHome() {
  const { data } = useLearner();
  const latest = data?.results.find((r) => r.percent !== null || r.absent);
  const weak = data?.topics.filter((t) => t.percent < 50) ?? [];
  const missedCount = data?.missed.reduce((n, m) => n + m.dates.length, 0) ?? 0;

  return (
    <LearnerScreen kicker={greeting().toUpperCase()} title={data ? `Hi ${data.learner.firstName}` : 'Hi'}>
      {data && (
        <>
          {data.classes.length === 0 && (
            <Panel>
              <Text style={ls.cardTitle}>Welcome! Join your first class</Text>
              <Text style={ls.muted}>Ask your teacher for the class code and enter it below. Your marks, tests and study material appear once you're in a class.</Text>
            </Panel>
          )}
          <JoinClassCard startOpen={data.classes.length === 0} />

          {/* Coming up */}
          <Text style={ls.section}>Coming up</Text>
          <Panel>
            {data.upcoming.length === 0 && <Text style={ls.muted}>No tests or tasks coming up.</Text>}
            {data.upcoming.slice(0, 3).map((u, i) => (
              <View key={`${u.title}${u.date}`} style={[styles.up, i > 0 && ls.divider]}>
                <View style={styles.dateBox}>
                  <Text style={styles.dateDay}>{new Date(`${u.date}T00:00:00`).getDate()}</Text>
                  <Text style={styles.dateMonth}>{new Date(`${u.date}T00:00:00`).toLocaleDateString('en-ZA', { month: 'short' })}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={ls.cardTitle}>{u.title}</Text>
                  <Text style={ls.muted}>
                    {u.subject} · {typeLabel(u.type)} · {niceDate(u.date)} · {u.totalMarks} marks
                  </Text>
                </View>
              </View>
            ))}
          </Panel>

          {/* Latest result */}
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
                  <View style={{ flex: 1 }}>
                    {!latest.absent && (
                      <Text style={styles.heroSub}>
                        {latest.mark} out of {latest.totalMarks}
                      </Text>
                    )}
                    {latest.classAverage !== null && <Text style={styles.heroSub}>Class average {Math.round(latest.classAverage)}%</Text>}
                  </View>
                </View>
                <Text style={styles.heroLink}>See all my marks {'→'}</Text>
              </Panel>
            </Pressable>
          )}

          {/* Work on */}
          {weak.length > 0 && (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/work')}>
              <Panel tone="warn">
                <View style={ls.row}>
                  <Ionicons name="flag-outline" size={20} color={colors.accent} />
                  <Text style={[ls.cardTitle, { flex: 1 }]}>Work on {weak[0].topic}</Text>
                  <Text style={styles.weakPct}>{Math.round(weak[0].percent)}%</Text>
                </View>
                <Text style={ls.muted}>
                  {weak[0].missedLessons.length
                    ? `You missed ${weak[0].missedLessons.length} lesson${weak[0].missedLessons.length > 1 ? 's' : ''} on this topic. Start by catching up.`
                    : `${weak.length > 1 ? `And ${weak.length - 1} more topic${weak.length > 2 ? 's' : ''}. ` : ''}See what to do next.`}
                </Text>
              </Panel>
            </Pressable>
          )}

          {/* Study partner */}
          {data.partners.map((p, i) => (
            <Panel key={i}>
              <View style={ls.row}>
                <Ionicons name="people-outline" size={20} color={colors.primary} />
                <Text style={[ls.cardTitle, { flex: 1 }]}>Your study partner: {p.partner}</Text>
              </View>
              <Text style={ls.muted}>
                {p.theyHelpWith ? `${p.partner.split(' ')[0]} can help you with ${p.theyHelpWith}` : 'Work together on this topic'}
                {p.youHelpWith ? `, and you can help with ${p.youHelpWith}.` : '.'}
              </Text>
            </Panel>
          ))}

          {missedCount > 0 && weak.every((w) => !w.missedLessons.length) && (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/work')}>
              <Panel>
                <Text style={ls.cardTitle}>
                  You missed {missedCount} lesson{missedCount > 1 ? 's' : ''} this term
                </Text>
                <Text style={ls.muted}>See what was taught so you can catch up.</Text>
              </Panel>
            </Pressable>
          )}

          {/* New material */}
          {data.materials.length > 0 && (
            <>
              <View style={ls.between}>
                <Text style={ls.section}>New from your teachers</Text>
                <Pressable accessibilityRole="button" onPress={() => router.navigate('/material')} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={ls.link}>All</Text>
                </Pressable>
              </View>
              <Panel>
                {data.materials.slice(0, 3).map((m, i) => (
                  <MaterialRow key={m.id} m={m} first={i === 0} />
                ))}
              </Panel>
            </>
          )}

        </>
      )}
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  up: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  dateBox: { width: 48, height: 52, borderRadius: 12, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 18, fontWeight: '800', color: colors.primaryDark },
  dateMonth: { fontSize: 11, fontWeight: '700', color: colors.primaryDark, textTransform: 'uppercase' },
  heroKicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: '#CFE5DF' },
  heroTitle: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  heroSub: { fontSize: 13.5, color: '#D7EAE4' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  heroBig: { fontSize: 40, fontWeight: '800', color: '#FFFFFF' },
  heroLink: { fontSize: 14, fontWeight: '700', color: '#FFFFFF', marginTop: 4 },
  weakPct: { fontSize: 16, fontWeight: '800', color: colors.accent },
});
