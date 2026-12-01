import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Bar, LearnerScreen, ls, Panel } from '@/components/learner-ui';
import { Chip } from '@/components/studio-ui';
import { colors } from '@/constants/colors';
import { subjectAverages } from '@/lib/learner';
import { useLearner } from '@/lib/learner-context';
import { typeLabel } from '@/lib/studio';

const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function MarksView({ kicker, title, subtitle, emptyText }: { kicker: string; title: string; subtitle: string; emptyText: string }) {
  const { data } = useLearner();
  const [classId, setClassId] = useState<string | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);

  const subjects = data ? subjectAverages(data.results) : [];
  const results = data?.results.filter((r) => classId === 'all' || r.classId === classId) ?? [];

  return (
    <LearnerScreen kicker={kicker} title={title} subtitle={subtitle}>
      {data && (
        <>
          {subjects.length === 0 && (
            <Panel>
              <Text style={ls.cardTitle}>No marks yet</Text>
              <Text style={ls.muted}>{emptyText}</Text>
            </Panel>
          )}

          {subjects.length > 0 && (
            <View style={styles.grid}>
              {subjects.map((s) => (
                <Pressable
                  key={s.classId}
                  accessibilityRole="button"
                  onPress={() => setClassId(classId === s.classId ? 'all' : s.classId)}
                  style={[styles.subject, classId === s.classId && styles.subjectOn]}>
                  <Text style={styles.subjectName} numberOfLines={1}>
                    {s.subject}
                  </Text>
                  <Text style={[styles.subjectAvg, s.average !== null && s.average < 50 && { color: colors.accent }]}>
                    {s.average === null ? '—' : `${Math.round(s.average)}%`}
                  </Text>
                  <Text style={ls.muted}>
                    term average · {s.count} mark{s.count === 1 ? '' : 's'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          {subjects.length > 1 && (
            <View style={styles.wrap}>
              <Chip label="All subjects" selected={classId === 'all'} onPress={() => setClassId('all')} />
              {subjects.map((s) => (
                <Chip key={s.classId} label={s.subject} selected={classId === s.classId} onPress={() => setClassId(s.classId)} />
              ))}
            </View>
          )}

          {results.map((r) => {
            const isOpen = open === r.taskId;
            const diff = r.percent !== null && r.classAverage !== null ? Math.round(r.percent - r.classAverage) : null;
            return (
              <Pressable key={r.taskId} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpen(isOpen ? null : r.taskId)}>
                <Panel>
                  <View style={ls.between}>
                    <View style={{ flex: 1 }}>
                      <Text style={ls.cardTitle}>{r.title}</Text>
                      <Text style={ls.muted}>
                        {r.subject} · {typeLabel(r.type)} · {niceDate(r.date)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.pct, r.percent !== null && r.percent < r.passPercent && { color: colors.accent }]}>
                        {r.absent ? 'Absent' : r.percent === null ? '—' : `${Math.round(r.percent)}%`}
                      </Text>
                      {r.mark !== null && (
                        <Text style={ls.muted}>
                          {num(r.mark)} / {num(r.totalMarks)}
                        </Text>
                      )}
                    </View>
                  </View>
                  {r.percent !== null && (
                    <View style={ls.row}>
                      <Bar percent={r.percent} pass={r.passPercent} />
                      {r.classAverage !== null && (
                        <Text style={styles.avg}>
                          class {Math.round(r.classAverage)}%{diff !== null && diff !== 0 ? ` (${diff > 0 ? '+' : ''}${diff})` : ''}
                        </Text>
                      )}
                    </View>
                  )}
                  {isOpen && (
                    <View style={{ gap: 8, marginTop: 4 }}>
                      {r.topics.length === 0 ? (
                        <Text style={ls.muted}>No topic breakdown for this one.</Text>
                      ) : (
                        <>
                          <Text style={styles.small}>By topic</Text>
                          {r.topics.map((t) => (
                            <View key={t.topic} style={ls.row}>
                              <Text style={styles.topic} numberOfLines={1}>
                                {t.topic}
                              </Text>
                              <Bar percent={t.percent} pass={r.passPercent} />
                              <Text style={styles.topicPct}>{Math.round(t.percent)}%</Text>
                            </View>
                          ))}
                        </>
                      )}
                    </View>
                  )}
                  {!isOpen && r.topics.length > 0 && <Text style={styles.more}>Tap to see by topic</Text>}
                </Panel>
              </Pressable>
            );
          })}
        </>
      )}
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  subject: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1.5, borderColor: colors.border, padding: 14 },
  subjectOn: { borderColor: colors.primary },
  subjectName: { fontSize: 14, fontWeight: '700', color: colors.text },
  subjectAvg: { fontSize: 28, fontWeight: '800', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pct: { fontSize: 22, fontWeight: '800', color: colors.text },
  avg: { fontSize: 12.5, color: colors.textMuted, minWidth: 90, textAlign: 'right' },
  small: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  topic: { width: 120, fontSize: 13.5, color: colors.text },
  topicPct: { width: 40, textAlign: 'right', fontSize: 13.5, color: colors.text },
  more: { fontSize: 12.5, color: colors.primary, fontWeight: '600' },
});
