import Ionicons from '@expo/vector-icons/Ionicons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, Pill, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { prettyDate, todayLocal } from '@/lib/dates';
import { isComplete } from '@/lib/overview';
import { loadTeacherClasses } from '@/lib/register';
import { assessmentReportHtml, learnerReportsHtml, termReportHtml } from '@/lib/report-html';
import { loadClassAnalysis, recordReport, type ClassAnalysis } from '@/lib/studio-home';
import { loadResults } from '@/lib/studio';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Who = 'all' | 'follow';

async function sharePdf(html: string, title: string) {
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) return Print.printAsync({ uri });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

export default function ReportsWorkspace() {
  const params = useLocalSearchParams<{ classId?: string }>();
  const today = todayLocal();
  const [classes, setClasses] = useState<{ id: string; name: string }[] | null>(null);
  const [classId, setClassId] = useState<string | null>(params.classId ?? null);
  const [data, setData] = useState<ClassAnalysis | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [who, setWho] = useState<Who>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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
      const d = await loadClassAnalysis(classId, today);
      setData(d);
      const marked = d.assessments.filter((a) => a.average !== null);
      setTaskId((cur) => (cur && d.assessments.some((a) => a.taskId === cur) ? cur : marked[marked.length - 1]?.taskId ?? null));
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

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      setMessage(await fn());
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const reportedIds = new Set(data?.reported.filter((r) => r.kind === 'assessment').map((r) => r.assessmentId) ?? []);
  const todo = data?.assessments.filter((a) => isComplete(a) && a.average !== null && !reportedIds.has(a.assessmentId)) ?? [];
  const chosen = data?.assessments.find((a) => a.taskId === taskId) ?? null;
  const followCount = data?.trends.filter((t) => t.followUp).length ?? 0;

  async function assessmentReport(taskToUse = taskId): Promise<string> {
    const a = data!.assessments.find((x) => x.taskId === taskToUse);
    if (!a) throw new Error('Choose an assessment.');
    const res = await loadResults(a.assessmentId);
    const byClass = <T extends { byClass: { className: string; average: number | null }[] }>(x: T) =>
      x.byClass.find((c) => c.className === data!.className)?.average ?? null;
    await sharePdf(
      assessmentReportHtml({
        className: data!.className,
        assessment: a,
        trends: data!.trends,
        topics: res.analysis.topics.map((t) => ({ name: t.topicName, average: byClass(t) })),
        questions: res.analysis.questions.map((q) => ({ label: q.label, maxMarks: q.maxMarks, topicName: q.topicName, average: byClass(q) })),
      }),
      `${a.title} report`
    );
    await recordReport(data!.classId, 'assessment', a.assessmentId);
    return `Report for ${a.title} made.`;
  }

  async function termReport(): Promise<string> {
    if (!data!.assessments.length) throw new Error('No assessments this term yet.');
    await sharePdf(termReportHtml({ className: data!.className, termStart: data!.termStart, assessments: data!.assessments, trends: data!.trends }), 'Term summary');
    await recordReport(data!.classId, 'term', null);
    return 'Term summary made.';
  }

  async function learnerReports(): Promise<string> {
    if (!data!.assessments.length) throw new Error('No assessments this term yet.');
    const list = data!.trends.filter((t) => who === 'all' || t.followUp);
    if (!list.length) throw new Error('No learners to include.');
    await sharePdf(
      learnerReportsHtml({
        className: data!.className,
        termStart: data!.termStart,
        assessments: data!.assessments,
        learners: list.map((t) => ({
          trend: t,
          topics: (data!.cells[t.learnerId] ?? []).map((c) => ({ topicName: c.topicName, percent: c.percent, gap: c.gap })),
          attendance: data!.attendance[t.learnerId],
        })),
      }),
      'Learner reports'
    );
    await recordReport(data!.classId, 'learners', null);
    return `${list.length} learner report${list.length > 1 ? 's' : ''} made.`;
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title="Reports" subtitle="Class and learner reports as PDFs to print or share" />

        {classes && classes.length > 1 && (
          <View style={styles.wrap}>
            {classes.map((c) => (
              <Chip key={c.id} label={c.name} selected={c.id === classId} onPress={() => setClassId(c.id)} />
            ))}
          </View>
        )}
        {classes?.length === 0 && <Muted>No classes yet.</Muted>}
        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}
        {classId && !data && !error && <ActivityIndicator color={colors.primary} />}

        {data && (
          <>
            {todo.length > 0 && (
              <>
                <SectionTitle>To complete · {todo.length}</SectionTitle>
                <Muted>Fully marked, but no report made yet.</Muted>
                {todo.map((a) => (
                  <Card key={a.taskId}>
                    <View style={styles.head}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.title}>{a.title}</Text>
                        <Text style={styles.sub}>
                          {prettyDate(a.date)} · average {a.average}%
                        </Text>
                      </View>
                      <Pill text="Ready" tone="info" />
                    </View>
                    <Button title="Make report" loading={busy === `todo:${a.taskId}`} onPress={() => run(`todo:${a.taskId}`, () => assessmentReport(a.taskId))} />
                  </Card>
                ))}
              </>
            )}

            <SectionTitle>Make a report for {data.className}</SectionTitle>

            <ReportCard icon="clipboard-outline" title="Assessment results" text="Averages, topics, questions and every learner's mark for one assessment.">
              {data.assessments.length === 0 ? (
                <Muted>No assessments this term yet.</Muted>
              ) : (
                <>
                  <View style={styles.wrap}>
                    {data.assessments.map((a) => (
                      <Chip key={a.taskId} label={a.title} selected={a.taskId === taskId} onPress={() => setTaskId(a.taskId)} disabled={a.average === null} />
                    ))}
                  </View>
                  {chosen && !isComplete(chosen) && <Muted>Not all marks are captured yet. Missing learners show as "Not captured".</Muted>}
                  <Button title="Make PDF" loading={busy === 'assessment'} disabled={!chosen || chosen.average === null} onPress={() => run('assessment', () => assessmentReport())} />
                </>
              )}
            </ReportCard>

            <ReportCard icon="grid-outline" title="Term summary" text={`Every learner and every assessment since ${prettyDate(data.termStart)}, with averages.`}>
              <Button title="Make PDF" variant="secondary" loading={busy === 'term'} disabled={!data.assessments.length} onPress={() => run('term', termReport)} />
            </ReportCard>

            <ReportCard icon="people-outline" title="Learner reports" text="One page per learner: results, topics doing well and to work on, attendance, and space for your comment.">
              <View style={styles.wrap}>
                <Chip label={`All learners · ${data.trends.length}`} selected={who === 'all'} onPress={() => setWho('all')} />
                <Chip label={`To follow up · ${followCount}`} selected={who === 'follow'} onPress={() => setWho('follow')} disabled={!followCount} />
              </View>
              <Button title="Make PDF" variant="secondary" loading={busy === 'learners'} disabled={!data.assessments.length} onPress={() => run('learners', learnerReports)} />
            </ReportCard>

            <Text style={styles.note}>Reports contain learner marks. Share them only with the school, or with each learner's own parent.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ReportCard({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Ionicons name={icon} size={20} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sub}>{text}</Text>
        </View>
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  sub: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  note: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
});
