import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StudioTop } from '@/components/studio-top';
import { Chip } from '@/components/studio-ui';
import { ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { todayLocal } from '@/lib/dates';
import { loadTeacherClasses } from '@/lib/register';
import { loadClassAnalysis, type ClassAnalysis } from '@/lib/studio-home';

const short = (n: string) => n.replace('Mathematics', 'Maths').replace('Grade ', 'Gr ');

export default function ClassOverview() {
  const params = useLocalSearchParams<{ classId?: string }>();
  const today = todayLocal();
  const [classes, setClasses] = useState<{ id: string; name: string }[] | null>(null);
  const [classId, setClassId] = useState<string | null>(params.classId ?? null);
  const [picking, setPicking] = useState(false);
  const [data, setData] = useState<ClassAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadTeacherClasses(today)
      .then((cs) => {
        setClasses(cs.map((c) => ({ id: c.id, name: c.name })));
        setClassId((cur) => cur ?? cs[0]?.id ?? null);
      })
      .catch((e) => setError(e.message));
  }, [today]);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setError(null);
      setData(await loadClassAnalysis(classId, today));
    } catch (e: any) {
      setError(e.message);
    }
  }, [classId, today]);

  useFocusEffect(
    useCallback(() => {
      setData(null);
      load();
    }, [load])
  );

  const current = classes?.find((c) => c.id === classId);
  const picker = (
    <Pressable accessibilityRole="button" onPress={() => setPicking(!picking)} style={styles.picker} disabled={!classes || classes.length < 2}>
      <Text style={styles.pickerText}>
        {current ? short(current.name) : 'Class'}
        {classes && classes.length > 1 ? ' ▾' : ''}
      </Text>
    </Pressable>
  );

  const risk = data?.trends.filter((t) => t.followUp).sort((a, b) => (a.average ?? 101) - (b.average ?? 101)) ?? [];
  const marked = data?.assessments.filter((a) => a.average !== null) ?? [];
  const weakest = data?.topics.filter((t) => t.average !== null).sort((a, b) => a.average! - b.average!)[0];
  const change = data && data.termAverage !== null && data.previousTermAverage !== null ? Math.round(data.termAverage - data.previousTermAverage) : null;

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
        <StudioTop
          kicker="CLASS OVERVIEW"
          title={data?.className ?? current?.name ?? 'Class overview'}
          subtitle={data ? `${data.learners.length} learners${data.termNumber ? ` · Term ${data.termNumber}` : ''} · ${data.assessments.length} assessment${data.assessments.length === 1 ? '' : 's'}` : undefined}
          right={picker}
        />

        {picking && classes && (
          <View style={styles.wrap}>
            {classes.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={c.id === classId}
                onPress={() => {
                  setClassId(c.id);
                  setPicking(false);
                }}
              />
            ))}
          </View>
        )}

        {classes?.length === 0 && <Muted>No classes yet.</Muted>}
        {error && <ErrorText>{error}</ErrorText>}
        {classId && !data && !error && <ActivityIndicator color={colors.primary} />}

        {data && (
          <>
            <View style={styles.row}>
              <Big value={data.termAverage === null ? '—' : `${Math.round(data.termAverage)}%`} label="Term average" />
              <Big value={data.attendancePercent === null ? '—' : `${data.attendancePercent}%`} label="Attendance" />
              <Big value={String(risk.length)} label="At risk" warn={risk.length > 0} />
            </View>

            <View style={styles.card}>
              <View style={styles.between}>
                <Text style={styles.cardTitle}>Term trend</Text>
                {change !== null && (
                  <Text style={[styles.change, { color: change < 0 ? colors.accent : colors.primary }]}>
                    {change < 0 ? '▼' : '▲'} {Math.abs(change)}% vs {data.termNumber && data.termNumber > 1 ? `Term ${data.termNumber - 1}` : 'last term'}
                  </Text>
                )}
              </View>
              {marked.length === 0 ? (
                <Muted>Capture marks for an assessment to see the trend.</Muted>
              ) : (
                <TrendChart points={marked.map((a) => ({ label: a.title, value: a.average!, pass: a.passPercent }))} />
              )}
            </View>

            {data.topics.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Topic strength</Text>
                {[...data.topics]
                  .filter((t) => t.average !== null)
                  .sort((a, b) => b.average! - a.average!)
                  .map((t) => {
                    const weak = t.topicId === weakest?.topicId && t.average! < 50;
                    return (
                      <Pressable
                        key={t.topicId}
                        accessibilityRole="button"
                        onPress={() => router.push({ pathname: '/insights/topic/[topicId]', params: { topicId: t.topicId, classId: data.classId } })}
                        style={styles.topicRow}>
                        <Text style={[styles.topicName, weak && styles.weakText]} numberOfLines={1}>
                          {t.topicName}
                        </Text>
                        <View style={styles.track}>
                          <View style={[styles.fill, { width: `${t.average}%`, backgroundColor: weak ? colors.accent : colors.primary }]} />
                        </View>
                        <Text style={[styles.topicPct, weak && styles.weakText]}>{Math.round(t.average!)}%</Text>
                      </Pressable>
                    );
                  })}
              </View>
            )}

            {weakest && weakest.average! < 50 && (
              <View style={styles.next}>
                <Text style={styles.nextKicker}>SUGGESTED NEXT STEP</Text>
                <Text style={styles.nextText}>Re-teach {weakest.topicName.toLowerCase()}, then a 5-mark check quiz to see if it landed.</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: '/tasks/papers/new',
                      params: { classId: data.classId, title: `Check quiz: ${weakest.topicName}`, marks: '5', type: 'informal', topicId: weakest.topicId },
                    })
                  }
                  style={styles.nextBtn}>
                  <Text style={styles.nextBtnText}>Create check quiz</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/insights/plan/new', params: { classId: data.classId, topicId: weakest.topicId } })}
                  style={styles.nextLink}>
                  <Text style={styles.nextLinkText}>Or start a support plan {'→'}</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.card}>
              <View style={styles.between}>
                <Text style={styles.cardTitle}>At-risk learners</Text>
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/classes/[classId]', params: { classId: data.classId } })} style={styles.allBtn}>
                  <Text style={styles.all}>All {data.learners.length}</Text>
                </Pressable>
              </View>
              {risk.length === 0 && <Muted>{marked.length ? 'Nobody is at risk right now.' : 'Shows once marks are captured.'}</Muted>}
              {risk.map((t, i) => {
                const att = data.attendance[t.learnerId];
                const absent = (att?.absent ?? 0) + t.absences;
                const marks = t.belowPass || t.slipping;
                const tag = marks && absent >= 2 ? 'Marks + absence' : marks ? 'Marks' : 'Absence';
                return (
                  <Pressable
                    key={t.learnerId}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: t.learnerId } })}
                    style={[styles.learner, i > 0 && styles.divider]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.name}>{t.name}</Text>
                      <Text style={styles.small}>
                        Term {t.average === null ? '—' : `${Math.round(t.average)}%`}
                        {t.slipping ? ' · dropping' : ''}
                        {att?.absent ? ` · ${att.absent} absence${att.absent > 1 ? 's' : ''}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.tag}>{tag}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/tasks/reports', params: { classId: data.classId } })} style={styles.bottom}>
              <Text style={styles.bottomText}>Generate term report</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Big({ value, label, warn }: { value: string; label: string; warn?: boolean }) {
  return (
    <View style={[styles.big, warn && styles.bigWarn]}>
      <Text style={[styles.bigValue, warn && { color: colors.accent }]}>{value}</Text>
      <Text style={styles.bigLabel}>{label}</Text>
    </View>
  );
}

/** Line chart drawn with plain views: dots joined by rotated lines, a dashed pass line, lowest point in orange. */
function TrendChart({ points }: { points: { label: string; value: number; pass: number }[] }) {
  const [w, setW] = useState(0);
  const H = 110;
  const pad = 16;
  const min = Math.max(0, Math.min(...points.map((p) => p.value), points[0].pass) - 10);
  const max = Math.min(100, Math.max(...points.map((p) => p.value), points[0].pass) + 10);
  const x = (i: number) => (points.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (points.length - 1));
  const y = (v: number) => 8 + (H - 16) * (1 - (v - min) / (max - min || 1));
  const lowest = points.reduce((lo, p, i) => (p.value < points[lo].value ? i : lo), 0);

  return (
    <View>
      <View style={{ height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && (
          <>
            {/* pass mark line */}
            <View style={[styles.passLine, { top: y(points[0].pass) }]} />
            {points.slice(1).map((p, i) => {
              const x1 = x(i);
              const y1 = y(points[i].value);
              const x2 = x(i + 1);
              const y2 = y(p.value);
              const len = Math.hypot(x2 - x1, y2 - y1);
              const angle = Math.atan2(y2 - y1, x2 - x1);
              return (
                <View
                  key={`l${i}`}
                  style={{ position: 'absolute', left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1.25, width: len, height: 2.5, backgroundColor: colors.primary, transform: [{ rotate: `${angle}rad` }] }}
                />
              );
            })}
            {points.map((p, i) => (
              <View
                key={`d${i}`}
                style={[styles.point, { left: x(i) - 6, top: y(p.value) - 6, backgroundColor: i === lowest && points.length > 1 ? colors.accent : colors.primary }]}
              />
            ))}
          </>
        )}
      </View>
      <View style={styles.trendLabels}>
        {points.map((p, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.trendLabel} numberOfLines={1}>
              {p.label}
            </Text>
            <Text style={[styles.trendValue, i === lowest && points.length > 1 && { color: colors.accent }]}>{Math.round(p.value)}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  picker: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, justifyContent: 'center' },
  pickerText: { fontSize: 13.5, fontWeight: '700', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 10 },
  big: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
  bigWarn: { backgroundColor: colors.accentTint, borderColor: '#F2D3B6' },
  bigValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  bigLabel: { fontSize: 12.5, color: colors.textMuted },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  change: { fontSize: 13, fontWeight: '700' },
  passLine: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#C9D1CB' },
  point: { position: 'absolute', width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#FFFFFF' },
  trendLabels: { flexDirection: 'row', marginTop: 8 },
  trendLabel: { fontSize: 11.5, color: colors.textMuted },
  trendValue: { fontSize: 13, fontWeight: '800', color: colors.text },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  topicName: { width: 110, fontSize: 13.5, color: colors.text },
  weakText: { color: colors.accent, fontWeight: '700' },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#E8EBE7', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  topicPct: { width: 40, textAlign: 'right', fontSize: 13.5, color: colors.text },
  next: { backgroundColor: colors.hero, borderRadius: 20, padding: 18, gap: 10 },
  nextKicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: '#CFE5DF' },
  nextText: { fontSize: 16.5, lineHeight: 23, fontWeight: '700', color: '#FFFFFF' },
  nextBtn: { backgroundColor: '#FFFFFF', minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  nextBtnText: { fontSize: 15, fontWeight: '700', color: colors.hero },
  nextLink: { minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  nextLinkText: { fontSize: 13.5, fontWeight: '600', color: '#D7EAE4' },
  allBtn: { minHeight: 36, justifyContent: 'center', paddingLeft: 12 },
  all: { fontSize: 14, fontWeight: '700', color: colors.primary },
  learner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 52 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  small: { fontSize: 12.5, color: colors.textMuted },
  tag: { fontSize: 12, fontWeight: '700', color: colors.accent, backgroundColor: colors.accentTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  bottom: { minHeight: 52, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  bottomText: { fontSize: 15, fontWeight: '700', color: colors.text },
});
