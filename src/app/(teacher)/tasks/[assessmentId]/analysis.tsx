import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { prettyDate } from '@/lib/dates';
import { analyseResults, analysisDocHtml } from '@/lib/results-analysis';
import { loadResultsSource, recordReport, type ResultsSource } from '@/lib/studio-home';

const BLUE = '#4472C4';
const f1 = (n: number | null) => (n === null ? '—' : n.toFixed(1));

/** "Analysis of Results": results table, bar graph and summary statistics, as on the school's form. */
export default function AnalysisOfResults() {
  const { assessmentId, classId } = useLocalSearchParams<{ assessmentId: string; classId?: string }>();
  const { memberships } = useAuth();
  const schoolName = memberships.find((m) => m.status === 'approved')?.schoolName ?? null;
  const [src, setSrc] = useState<ResultsSource | null>(null);
  const [scope, setScope] = useState<string>(classId ?? 'all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!assessmentId) return;
      loadResultsSource(assessmentId)
        .then(setSrc)
        .catch((e) => setError(e.message));
    }, [assessmentId])
  );

  const chosen = useMemo(() => (src ? (scope === 'all' ? src.classes : src.classes.filter((c) => c.classId === scope)) : []), [src, scope]);
  const result = useMemo(
    () => (src ? analyseResults(chosen.flatMap((c) => c.percents), src.passPercent, chosen.reduce((n, c) => n + c.absent, 0)) : null),
    [src, chosen]
  );
  const scopeLabel = scope === 'all' ? (src && src.classes.length > 1 ? `All classes (${src.classes.map((c) => c.className).join(', ')})` : chosen[0]?.className ?? '') : chosen[0]?.className ?? '';

  async function makePdf() {
    if (!src || !result) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const html = analysisDocHtml({
        schoolName,
        subjectGrade: src.subjectGrade,
        termLabel: src.termLabel,
        assessmentTitle: src.title,
        scopeLabel,
        dateLabel: prettyDate(src.date),
        totalMarks: src.totalMarks,
        result,
      });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Analysis of Results', UTI: 'com.adobe.pdf' });
      } else {
        await Print.printAsync({ uri });
      }
      await Promise.all(chosen.map((c) => recordReport(c.classId, 'assessment', src.assessmentId)));
      setMessage('Analysis of Results made.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!src || !result) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Analysis of Results" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const max = Math.max(1, ...result.rows.map((r) => r.count));
  const modal = result.modalClasses.map((m) => `${m.label} (${m.count})`).join(', ') || '—';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title="Analysis of Results" subtitle={`${src.title} · ${prettyDate(src.date)}`} />

        {src.classes.length > 1 && (
          <View style={styles.wrap}>
            <Chip label={`All classes · ${src.classes.reduce((n, c) => n + c.percents.length, 0)}`} selected={scope === 'all'} onPress={() => setScope('all')} />
            {src.classes.map((c) => (
              <Chip key={c.classId} label={`${c.className} · ${c.percents.length}`} selected={scope === c.classId} onPress={() => setScope(c.classId)} />
            ))}
          </View>
        )}

        <View style={styles.doc}>
          {schoolName && <Text style={styles.school}>{schoolName}</Text>}
          <Text style={styles.h1}>
            {src.subjectGrade}
            {src.termLabel ? ` — ${src.termLabel}` : ''}
          </Text>
          <Text style={styles.h2}>Analysis of Results</Text>
          <Text style={styles.total}>
            Total Learners: {result.total}
            {result.absent ? <Text style={styles.absent}> ({result.absent} absent, not included)</Text> : null}
          </Text>

          <Text style={styles.h3}>Results Table</Text>
          <View style={styles.table}>
            <View style={styles.tr}>
              <Text style={[styles.th, { flex: 1.1 }]}>Percentage Range</Text>
              <Text style={styles.th}>Learners</Text>
              <Text style={styles.th}>Rel. freq. (%)</Text>
            </View>
            {result.rows.map((r, i) => (
              <View key={r.label} style={[styles.tr, i % 2 === 1 && styles.alt]}>
                <Text style={[styles.td, { flex: 1.1 }]}>{r.label}</Text>
                <Text style={styles.td}>{r.count}</Text>
                <Text style={styles.td}>{r.percent.toFixed(1)}</Text>
              </View>
            ))}
            <View style={[styles.tr, styles.totalRow]}>
              <Text style={[styles.td, styles.bold, { flex: 1.1 }]}>TOTAL</Text>
              <Text style={[styles.td, styles.bold]}>{result.total}</Text>
              <Text style={[styles.td, styles.bold]}>{result.total ? '100.0' : '0.0'}</Text>
            </View>
          </View>

          <Text style={styles.h3}>Bar Graph Representation</Text>
          <View style={styles.chart}>
            {result.rows.map((r) => (
              <View key={r.label} style={styles.col}>
                <Text style={styles.barValue}>{r.count}</Text>
                <View style={[styles.bar, { height: Math.max(2, (r.count / max) * 150) }]} />
                <Text style={styles.barLabel}>{r.label.replace('–', '-')}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.axis}>Percentage Range</Text>

          <Text style={styles.h3}>Summary Statistics</Text>
          <View style={styles.table}>
            {[
              ['Total learners', String(result.total)],
              ['Mean', `${f1(result.mean)}%`],
              ['Median', `${f1(result.median)}% (${result.medianClass ?? '—'})`],
              ['Modal class', modal],
              [`Pass rate (≥${result.passPercent}%)`, `${f1(result.passRate)}% (${result.passed})`],
              ['Below 50% (at risk)', `${f1(result.below50Rate)}% (${result.below50})`],
              ['60% and above', `${f1(result.above60Rate)}% (${result.above60})`],
              ['Highest / lowest', `${f1(result.highest)}% / ${f1(result.lowest)}%`],
            ].map(([k, v], i) => (
              <View key={k} style={[styles.tr, i % 2 === 1 && styles.alt]}>
                <Text style={[styles.td, { flex: 1.1 }]}>{k}</Text>
                <Text style={[styles.td, styles.bold, { flex: 1.3 }]}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {result.total === 0 && <Muted>No marks captured yet for this {scope === 'all' ? 'assessment' : 'class'}.</Muted>}
        <Muted>The pass mark ({result.passPercent}%) comes from the assessment. Mean and median use each learner's actual mark.</Muted>
        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}
        <Button title="Make PDF to print or share" onPress={makePdf} loading={busy} disabled={result.total === 0} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  doc: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 4 },
  school: { fontSize: 20, fontWeight: '700', color: '#1F3864', textAlign: 'center', fontFamily: 'serif' },
  h1: { fontSize: 18, fontWeight: '700', color: '#2E74B5', fontFamily: 'serif' },
  h2: { fontSize: 16, fontWeight: '700', color: '#1F3864', fontFamily: 'serif' },
  total: { fontSize: 15, fontWeight: '700', color: '#000', fontFamily: 'serif' },
  absent: { fontSize: 13, fontWeight: '400', color: colors.textMuted },
  h3: { fontSize: 16, color: '#2E74B5', marginTop: 12, marginBottom: 4, fontFamily: 'serif' },
  table: { borderWidth: 1.5, borderColor: '#000' },
  tr: { flexDirection: 'row' },
  alt: { backgroundColor: '#F2F2F2' },
  totalRow: { backgroundColor: '#D9E2F3' },
  th: { flex: 1, backgroundColor: BLUE, color: '#FFFFFF', fontWeight: '700', fontSize: 12.5, padding: 6, textAlign: 'center', borderWidth: 0.75, borderColor: '#000' },
  td: { flex: 1, fontSize: 13.5, padding: 6, textAlign: 'center', color: '#000', borderWidth: 0.75, borderColor: '#000' },
  bold: { fontWeight: '700' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 200, borderLeftWidth: 1, borderBottomWidth: 1, borderColor: '#333', paddingHorizontal: 4, gap: 4 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '70%', backgroundColor: BLUE, borderWidth: 1, borderColor: '#2F528F' },
  barValue: { fontSize: 11, color: '#000', marginBottom: 2 },
  barLabel: { position: 'absolute', bottom: -18, fontSize: 9.5, color: '#000' },
  axis: { textAlign: 'center', fontSize: 12, color: '#000', marginTop: 20 },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
