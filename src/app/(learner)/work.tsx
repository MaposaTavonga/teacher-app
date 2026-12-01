import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { Bar, LearnerScreen, ls, MaterialRow, Panel } from '@/components/learner-ui';
import { colors } from '@/constants/colors';
import { useLearner } from '@/lib/learner-context';

const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });

export default function WorkOn() {
  const { data } = useLearner();
  const weak = data?.topics.filter((t) => t.percent < 50) ?? [];
  const strong = data?.topics.filter((t) => t.percent >= 70).sort((a, b) => b.percent - a.percent) ?? [];
  // Missed lessons on topics that haven't been assessed yet.
  const assessed = new Set(data?.topics.map((t) => `${t.classId}:${t.topicId}`) ?? []);
  const missedOnly = data?.missed.filter((m) => !assessed.has(`${m.classId}:${m.topicId}`)) ?? [];

  return (
    <LearnerScreen kicker="WORK ON" title="What to do next" subtitle="Topics below 50% in your marks, and lessons you missed.">
      {data && (
        <>
          {weak.length === 0 && missedOnly.length === 0 && (
            <Panel>
              <View style={ls.row}>
                <Ionicons name="checkmark-circle-outline" size={22} color={colors.primary} />
                <Text style={[ls.cardTitle, { flex: 1 }]}>Nothing to catch up on</Text>
              </View>
              <Text style={ls.muted}>{data.topics.length ? 'You are at 50% or more in every topic so far. Keep it up.' : 'Once your teacher releases marks, topics to work on show here.'}</Text>
            </Panel>
          )}

          {weak.map((t) => {
            const materials = data.materials.filter((m) => m.topicId === t.topicId);
            const partner = data.partners.find((p) => p.theyHelpWith === t.topic);
            return (
              <Panel key={`${t.classId}:${t.topicId}`}>
                <View style={ls.between}>
                  <View style={{ flex: 1 }}>
                    <Text style={ls.cardTitle}>{t.topic}</Text>
                    <Text style={ls.muted}>{t.subject}</Text>
                  </View>
                  <Text style={styles.pct}>{Math.round(t.percent)}%</Text>
                </View>
                <Bar percent={t.percent} />

                {t.missedLessons.length > 0 && (
                  <View style={styles.step}>
                    <Text style={styles.stepNo}>1</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stepTitle}>Catch up on the lessons you missed</Text>
                      <Text style={ls.muted}>You were absent on {t.missedLessons.map(niceDate).join(', ')}. Copy the notes from a classmate or use the material below.</Text>
                    </View>
                  </View>
                )}
                <View style={styles.step}>
                  <Text style={styles.stepNo}>{t.missedLessons.length ? 2 : 1}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stepTitle}>{materials.length ? 'Go through the material from your teacher' : 'Redo the questions on this topic'}</Text>
                    <Text style={ls.muted}>
                      {materials.length ? 'Start with the notes, then try the worksheet.' : 'Go back over your test and your class notes, and ask your teacher what to practise.'}
                    </Text>
                  </View>
                </View>
                {partner && (
                  <View style={styles.step}>
                    <Text style={styles.stepNo}>{t.missedLessons.length ? 3 : 2}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stepTitle}>Work with {partner.partner}</Text>
                      <Text style={ls.muted}>Your study partner can help you with this topic.</Text>
                    </View>
                  </View>
                )}
                {materials.map((m, i) => (
                  <MaterialRow key={m.id} m={m} first={i === 0} />
                ))}
              </Panel>
            );
          })}

          {missedOnly.length > 0 && (
            <>
              <Text style={ls.section}>Lessons you missed</Text>
              <Panel>
                {missedOnly.map((m, i) => (
                  <View key={`${m.classId}:${m.topicId}`} style={[{ paddingVertical: 8 }, i > 0 && ls.divider]}>
                    <Text style={ls.cardTitle}>{m.topic}</Text>
                    <Text style={ls.muted}>
                      {m.className} · {m.dates.map(niceDate).join(', ')}
                    </Text>
                  </View>
                ))}
                <Text style={ls.muted}>Catch up before the next test on these topics.</Text>
              </Panel>
            </>
          )}

          {strong.length > 0 && (
            <>
              <Text style={ls.section}>Doing well</Text>
              <Panel>
                {strong.map((t) => (
                  <View key={`${t.classId}:${t.topicId}`} style={ls.row}>
                    <Text style={styles.topic} numberOfLines={1}>
                      {t.topic}
                    </Text>
                    <Bar percent={t.percent} />
                    <Text style={styles.small}>{Math.round(t.percent)}%</Text>
                  </View>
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
  pct: { fontSize: 22, fontWeight: '800', color: colors.accent },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNo: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primaryTint, color: colors.primaryDark, textAlign: 'center', lineHeight: 24, fontWeight: '800', fontSize: 13, overflow: 'hidden' },
  stepTitle: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  topic: { width: 120, fontSize: 13.5, color: colors.text },
  small: { width: 40, textAlign: 'right', fontSize: 13.5, color: colors.text },
});
