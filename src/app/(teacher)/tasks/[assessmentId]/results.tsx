import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StudioTop } from '@/components/studio-top';
import { Chip } from '@/components/studio-ui';
import { ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { todayLocal } from '@/lib/dates';
import { showNumber } from '@/lib/numbers';
import { shareAnalysisOfResults } from '@/lib/pdf-share';
import { learnerPercents, markSpread, questionInsights, supportRows, weakestQuestion } from '@/lib/results-view';
import { loadResults, type ResultsData } from '@/lib/studio';
import { loadSupportContext, type SupportContext } from '@/lib/studio-home';

export default function Results() {
  const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>();
  const { memberships } = useAuth();
  const schoolName = memberships.find((m) => m.status === 'approved')?.schoolName ?? null;
  const [data, setData] = useState<ResultsData | null>(null);
  const [ctx, setCtx] = useState<SupportContext>({ absences: {}, previous: {}, termLabel: null });
  const [taskId, setTaskId] = useState<string | 'all'>('all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!assessmentId) return;
    try {
      setError(null);
      const d = await loadResults(assessmentId);
      setData(d);
      loadSupportContext(assessmentId, d.workspace.date, d.workspace.classes.map((c) => c.classId), todayLocal())
        .then(setCtx)
        .catch(() => undefined); // reasons are a bonus; results still show
    } catch (e: any) {
      setError(e.message);
    }
  }, [assessmentId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const scope = taskId === 'all' ? undefined : taskId;
  const view = useMemo(() => {
    if (!data) return null;
    const pass = data.workspace.passPercent;
    const percents = [...learnerPercents(data.input, scope).values()];
    const qs = questionInsights(data.input, scope);
    return {
      percents,
      spread: markSpread(percents, pass),
      qs,
      weakest: weakestQuestion(qs, pass),
      support: supportRows(data.input, pass, ctx, scope),
    };
  }, [data, ctx, scope]);

  async function hodReport() {
    if (!data) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const cls = scope ? data.workspace.classes.find((c) => c.taskId === scope)?.classId : null;
      await shareAnalysisOfResults(data.workspace.id, schoolName, cls);
      setMessage('HOD report made.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data || !view) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <StudioTop kicker="RESULTS" title="Results" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const ws = data.workspace;
  const classes = scope ? ws.classes.filter((c) => c.taskId === scope) : ws.classes;
  const enrolled = classes.reduce((n, c) => n + c.enrolled, 0);
  const captured = classes.reduce((n, c) => n + c.captured, 0);
  const complete = enrolled > 0 && captured >= enrolled;
  const avg = view.percents.length ? Math.round(view.percents.reduce((s, p) => s + p, 0) / view.percents.length) : null;
  const high = view.percents.length ? Math.round(Math.max(...view.percents)) : null;
  const below = view.percents.filter((p) => p < ws.passPercent).length;
  const maxBin = Math.max(1, ...view.spread.map((b) => b.count));
  const weakTopicQ = view.weakest ? ws.questions.find((q) => q.id === view.weakest!.q.id) : undefined;
  const planClass = (scope ? ws.classes.find((c) => c.taskId === scope) : ws.classes[0])?.classId;
  const classNames = ws.classes.map((c) => c.className).join(', ');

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
          kicker="RESULTS"
          title={ws.title}
          subtitle={`${classNames} · ${showNumber(ws.totalMarks)} marks · ${captured} of ${enrolled} captured`}
          right={<Text style={[styles.status, complete ? styles.statusDone : styles.statusOpen]}>{complete ? 'Analysed' : 'Marking'}</Text>}
        />

        {ws.classes.length > 1 && (
          <View style={styles.wrap}>
            <Chip label="All classes" selected={taskId === 'all'} onPress={() => setTaskId('all')} />
            {ws.classes.map((c) => (
              <Chip key={c.taskId} label={c.className} selected={taskId === c.taskId} onPress={() => setTaskId(c.taskId)} />
            ))}
          </View>
        )}

        {!complete && (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/tasks/[assessmentId]', params: { assessmentId: ws.id } })} style={styles.notice}>
            <Text style={styles.noticeText}>
              {enrolled - captured} learner{enrolled - captured === 1 ? '' : 's'} still to capture. Results update as marks come in. Capture now {'→'}
            </Text>
          </Pressable>
        )}

        <View style={styles.row}>
          <Big value={avg === null ? '—' : `${avg}%`} label="Class average" />
          <Big value={high === null ? '—' : `${high}%`} label="Highest" />
          <Big value={String(below)} label={`Below ${showNumber(ws.passPercent)}%`} warn={below > 0} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mark spread</Text>
          <View style={styles.spread}>
            {view.spread.map((b) => (
              <View key={b.label} style={styles.spreadCol} accessibilityLabel={`${b.label}: ${b.count} learners`}>
                <Text style={styles.spreadCount}>{b.count || ''}</Text>
                <View style={[styles.spreadBar, { height: 6 + (b.count / maxBin) * 90, backgroundColor: b.weak ? colors.accent : colors.primary, opacity: b.count ? 1 : 0.25 }]} />
                <Text style={styles.spreadLabel}>{b.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {view.qs.length > 0 && (
          <View style={styles.card}>
            <View style={styles.between}>
              <Text style={styles.cardTitle}>By question</Text>
              <Text style={styles.small}>class average</Text>
            </View>
            {view.qs.map((q) => {
              const weak = view.weakest?.q.id === q.id;
              return (
                <View key={q.id} style={[styles.qRow, weak && styles.qWeak]}>
                  <Text style={[styles.qLabel, weak && { color: colors.accent }]}>{q.label}</Text>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${q.average ?? 0}%`, backgroundColor: weak ? colors.accent : colors.primary }]} />
                  </View>
                  <Text style={[styles.qPct, weak && { color: colors.accent, fontWeight: '800' }]}>{q.average === null ? '—' : `${Math.round(q.average)}%`}</Text>
                </View>
              );
            })}
            {view.weakest && <Text style={styles.weakNote}>{view.weakest.note}</Text>}
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.between}>
            <Text style={styles.cardTitle}>Needs support</Text>
            <Text style={styles.small}>marks + absences</Text>
          </View>
          {view.support.length === 0 && <Muted>Nobody is below the pass mark.</Muted>}
          {view.support.map((s, i) => (
            <Pressable
              key={s.learnerId}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: s.learnerId } })}
              style={[styles.learner, i > 0 && styles.divider]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{s.name}</Text>
                <Text style={styles.small}>{s.reasons.join(' · ')}</Text>
              </View>
              <Text style={styles.lowPct}>{s.percent}%</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>Next steps</Text>
        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}
        <Pressable accessibilityRole="button" onPress={hodReport} disabled={busy || !view.percents.length} style={[styles.hero, (!view.percents.length || busy) && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.heroText}>Generate HOD report (PDF)</Text>}
        </Pressable>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/tasks/reports', params: planClass ? { classId: planClass } : {} })}
            style={[styles.btn, styles.btnPlain]}>
            <Text style={styles.btnPlainText}>Share with parents</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!weakTopicQ?.topicId || !planClass}
            onPress={() => router.push({ pathname: '/insights/plan/new', params: { classId: planClass!, topicId: weakTopicQ!.topicId! } })}
            style={[styles.btn, styles.btnOutline, (!weakTopicQ?.topicId || !planClass) && { opacity: 0.45 }]}>
            <Text style={styles.btnOutlineText}>{view.weakest ? `Plan ${view.weakest.q.label} re-teach` : 'Plan a re-teach'}</Text>
          </Pressable>
        </View>
        {view.weakest && !weakTopicQ?.topicId && <Muted>Link {view.weakest.q.label} to a topic to plan a re-teach for it.</Muted>}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/tasks/[assessmentId]/analysis', params: { assessmentId: ws.id } })}
          style={styles.link}>
          <Text style={styles.linkText}>Analysis of Results table and graph {'→'}</Text>
        </Pressable>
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  status: { fontSize: 12.5, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  statusDone: { backgroundColor: colors.infoTint, color: colors.info },
  statusOpen: { backgroundColor: colors.accentTint, color: colors.accent },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notice: { backgroundColor: colors.accentTint, borderRadius: 14, padding: 12 },
  noticeText: { color: colors.accent, fontSize: 13.5, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10 },
  big: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
  bigWarn: { backgroundColor: colors.accentTint, borderColor: '#F2D3B6' },
  bigValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  bigLabel: { fontSize: 12.5, color: colors.textMuted },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  small: { fontSize: 12.5, color: colors.textMuted },
  spread: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 130, paddingTop: 10 },
  spreadCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  spreadCount: { fontSize: 11, color: colors.textMuted },
  spreadBar: { width: '100%', borderRadius: 6 },
  spreadLabel: { fontSize: 12, color: colors.textMuted },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30, paddingHorizontal: 6, borderRadius: 8 },
  qWeak: { backgroundColor: colors.accentTint },
  qLabel: { width: 40, fontSize: 14, fontWeight: '700', color: colors.text },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#E8EBE7', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  qPct: { width: 44, textAlign: 'right', fontSize: 13.5, color: colors.text },
  weakNote: { fontSize: 13.5, lineHeight: 19, color: colors.accent },
  learner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 52 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  lowPct: { fontSize: 16, fontWeight: '800', color: colors.accent },
  section: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 4 },
  hero: { backgroundColor: colors.hero, borderRadius: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  heroText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  btn: { flex: 1, minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  btnPlain: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  btnPlainText: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  btnOutline: { borderWidth: 1.5, borderColor: colors.primary },
  btnOutlineText: { fontSize: 14.5, fontWeight: '700', color: colors.primary },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
