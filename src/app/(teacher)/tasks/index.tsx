import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatButton } from '@/components/chat-button';
import { ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { todayLocal } from '@/lib/dates';
import type { Stage } from '@/lib/overview';
import { typeLabel } from '@/lib/studio';
import { loadStudioHome, type StudioHome } from '@/lib/studio-home';

type IconName = ComponentProps<typeof Ionicons>['name'];

const STAGES: { key: Stage; label: string }[] = [
  { key: 'drafting', label: 'Drafting' },
  { key: 'marking', label: 'Marking' },
  { key: 'analysed', label: 'Analysed' },
  { key: 'reported', label: 'Reported' },
];
const STAGE_TONE: Record<Stage, { bg: string; fg: string }> = {
  drafting: { bg: '#EEF0EC', fg: colors.textMuted },
  marking: { bg: colors.accentTint, fg: colors.accent },
  analysed: { bg: colors.infoTint, fg: colors.info },
  reported: { bg: colors.primaryTint, fg: colors.primaryDark },
};
const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });
const short = (n: string) => n.replace('Mathematics', 'Maths').replace('Grade ', 'Gr ');

export default function StudioHomeScreen() {
  const today = todayLocal();
  const [data, setData] = useState<StudioHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await loadStudioHome(today));
    } catch (e: any) {
      setError(e.message);
    }
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const n = data?.needsNow;
  const latestResults = data?.pipeline.items.find((i) => i.kind === 'assessment' && (i.stage === 'analysed' || i.stage === 'reported'));
  const items = data ? (stage ? data.pipeline.items.filter((i) => i.stage === stage) : data.pipeline.items).slice(0, 5) : [];
  const sub = data
    ? [data.termNumber ? `Term ${data.termNumber}` : null, data.week ? `Week ${data.week}` : null, `${data.classes.length} class${data.classes.length === 1 ? '' : 'es'}`].filter(Boolean).join(' · ')
    : '';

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
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>TASKS</Text>
            <Text style={styles.title}>Assessment Studio</Text>
            {!!sub && <Text style={styles.subtitle}>{sub}</Text>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="All assessments" onPress={() => router.push('/tasks/assessments')} style={styles.search}>
            <Ionicons name="search" size={20} color={colors.text} />
          </Pressable>
          <ChatButton />
        </View>

        {error && <ErrorText>{error}</ErrorText>}
        {!data && !error && <ActivityIndicator color={colors.primary} />}

        {data && (
          <>
            {/* NEEDS YOU NOW */}
            <View style={styles.hero}>
              <View style={styles.heroTop}>
                <Text style={styles.heroKicker}>NEEDS YOU NOW</Text>
                {n ? <Text style={styles.heroPill}>Marking</Text> : null}
              </View>
              {n ? (
                <>
                  <View style={styles.heroRow}>
                    <Ring done={n.captured} total={n.enrolled} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.heroTitle}>{n.title}</Text>
                      <Text style={styles.heroSub}>
                        {n.className} · {typeLabel(n.type)}
                      </Text>
                      <Text style={styles.heroSub}>
                        {niceDate(n.date)} · {n.totalMarks} marks · {n.captured} of {n.enrolled} captured
                      </Text>
                    </View>
                  </View>
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push({ pathname: '/tasks/[assessmentId]/capture/[taskId]', params: { assessmentId: n.assessmentId, taskId: n.taskId } })}
                      style={[styles.heroBtn, styles.heroBtnWhite]}>
                      <Text style={styles.heroBtnWhiteText}>Capture on phone</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push({ pathname: '/tasks/[assessmentId]/upload/[taskId]', params: { assessmentId: n.assessmentId, taskId: n.taskId } })}
                      style={[styles.heroBtn, styles.heroBtnOutline]}>
                      <Text style={styles.heroBtnOutlineText}>Upload Excel</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.heroNote}>
                    {n.otherClasses ? `${n.otherClasses} more class${n.otherClasses > 1 ? 'es' : ''} to capture after this. ` : ''}Analysis and the report unlock as soon as marks are in.
                  </Text>
                </>
              ) : data.reportsTodo.length ? (
                <>
                  <Text style={styles.heroTitle}>All marks are in</Text>
                  <Text style={styles.heroSub}>
                    {data.reportsTodo[0].title} is analysed. Make the HOD report while it's fresh.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/tasks/[assessmentId]/results', params: { assessmentId: data.reportsTodo[0].assessmentId } })}
                    style={[styles.heroBtn, styles.heroBtnWhite, { flex: 0 }]}>
                    <Text style={styles.heroBtnWhiteText}>Open results</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.heroTitle}>You're up to date</Text>
                  <Text style={styles.heroSub}>No marks waiting and no reports outstanding.</Text>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/tasks/papers/new')} style={[styles.heroBtn, styles.heroBtnWhite, { flex: 0 }]}>
                    <Text style={styles.heroBtnWhiteText}>Set your next paper</Text>
                  </Pressable>
                </>
              )}
            </View>

            {/* STUDIO TOOLS */}
            <View style={styles.sectionRow}>
              <Text style={styles.section}>Studio tools</Text>
              <Pressable accessibilityRole="button" onPress={() => router.push('/tasks/new')} style={styles.linkBtn}>
                <Text style={styles.link}>+ New assessment</Text>
              </Pressable>
            </View>
            <View style={styles.grid}>
              <Tool icon="document-text-outline" tint={colors.primaryTint} fg={colors.primary} title="Set a paper" sub="Questions, marks, memo & CAPS balance" href="/tasks/papers" />
              <Tool
                icon="checkbox-outline"
                tint={colors.accentTint}
                fg={colors.accent}
                title="Capture marks"
                sub="Per question, on phone or from Excel"
                href={n ? { pathname: '/tasks/[assessmentId]', params: { assessmentId: n.assessmentId } } : { pathname: '/tasks/assessments', params: { filter: 'needs' } }}
              />
              <Tool
                icon="bar-chart-outline"
                tint={colors.infoTint}
                fg={colors.info}
                title="Results analysis"
                sub="Which questions & learners need help"
                href={latestResults ? { pathname: '/tasks/[assessmentId]/results', params: { assessmentId: latestResults.id } } : { pathname: '/tasks/assessments', params: { filter: 'done' } }}
              />
              <Tool icon="people-outline" tint={colors.purpleTint} fg={colors.purple} title="Class overview" sub="Trends, weak topics, at-risk learners" href="/tasks/analysis" />
              <Tool icon="newspaper-outline" tint={colors.primaryTint} fg={colors.primary} title="Reports" sub="HOD analysis, parent & term reports" href="/tasks/reports" />
              <Tool icon="albums-outline" tint="#EEF0EC" fg={colors.text} title="Question bank" sub="Reuse your past questions by topic" href="/tasks/bank" />
            </View>
            <View style={styles.later}>
              <Ionicons name="sparkles-outline" size={20} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.laterTitle}>AI paper assistant</Text>
                <Text style={styles.laterSub}>Draft new papers from your past papers</Text>
              </View>
              <Text style={styles.laterPill}>Later</Text>
            </View>

            {/* PIPELINE */}
            <Text style={styles.section}>Pipeline</Text>
            <View style={styles.stages}>
              {STAGES.map((s) => {
                const on = stage === s.key;
                return (
                  <Pressable
                    key={s.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setStage(on ? null : s.key)}
                    style={[styles.stage, on && { borderColor: STAGE_TONE[s.key].fg, backgroundColor: STAGE_TONE[s.key].bg }]}>
                    <Text style={[styles.stageCount, on && { color: STAGE_TONE[s.key].fg }]}>{data.pipeline.counts[s.key]}</Text>
                    <Text style={[styles.stageLabel, on && { color: STAGE_TONE[s.key].fg }]}>{s.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.list}>
              {items.length === 0 && <Muted>{stage ? 'Nothing here.' : 'Set a paper or create an assessment to get started.'}</Muted>}
              {items.map((i, idx) => (
                <Pressable
                  key={`${i.kind}:${i.id}`}
                  accessibilityRole="button"
                  onPress={() =>
                    i.kind === 'paper'
                      ? router.push({ pathname: '/tasks/papers/[paperId]', params: { paperId: i.id } })
                      : i.stage === 'marking'
                        ? router.push({ pathname: '/tasks/[assessmentId]', params: { assessmentId: i.id } })
                        : router.push({ pathname: '/tasks/[assessmentId]/results', params: { assessmentId: i.id } })
                  }
                  style={[styles.item, idx > 0 && styles.divider]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>{i.title}</Text>
                    <Text style={styles.itemSub}>{i.sub}</Text>
                  </View>
                  <Text style={[styles.stagePill, { backgroundColor: STAGE_TONE[i.stage].bg, color: STAGE_TONE[i.stage].fg }]}>{STAGES.find((s) => s.key === i.stage)!.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* CLASS PULSE */}
            <View style={styles.sectionRow}>
              <Text style={styles.section}>Class pulse</Text>
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/classes')} style={styles.linkBtn}>
                <Text style={styles.link}>All classes</Text>
              </Pressable>
            </View>
            {data.classes.length === 0 && <Muted>No classes yet. Create one in the Classes tab.</Muted>}
            <View style={styles.grid}>
              {data.classes.map((c) => {
                const change = c.termAverage !== null && c.previousTermAverage !== null ? Math.round(c.termAverage - c.previousTermAverage) : null;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/tasks/analysis', params: { classId: c.id } })}
                    style={styles.pulse}>
                    <Text style={styles.pulseName} numberOfLines={1}>
                      {short(c.name)}
                    </Text>
                    <Text style={styles.pulseAvg}>{c.termAverage === null ? '—' : `${Math.round(c.termAverage)}%`}</Text>
                    <Text style={[styles.pulseSub, change !== null && { color: change < 0 ? colors.accent : colors.primary }]}>
                      {change === null ? 'No earlier term' : `${change < 0 ? '▼' : '▲'} ${Math.abs(change)}%`}
                      <Text style={styles.pulseSub}> · {c.atRisk} at risk</Text>
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {data.weakTopic && (
              <View style={styles.tip}>
                <View style={styles.tipIcon}>
                  <Ionicons name="bulb-outline" size={20} color={colors.accent} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.tipText}>
                    <Text style={{ fontWeight: '800' }}>{data.weakTopic.topicName}</Text> is the weakest topic in {short(data.weakTopic.className)} — {data.weakTopic.below} of {data.weakTopic.total} learners are below 50%.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/insights/topic/[topicId]', params: { topicId: data.weakTopic!.topicId, classId: data.weakTopic!.classId } })}>
                    <Text style={styles.tipLink}>Plan a re-teach {'→'}</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Progress ring made of dots (no extra libraries). */
function Ring({ done, total }: { done: number; total: number }) {
  const DOTS = 28;
  const R = 30;
  const filled = total ? Math.round((done / total) * DOTS) : 0;
  return (
    <View style={styles.ring} accessibilityLabel={`${done} of ${total} captured`}>
      {Array.from({ length: DOTS }, (_, i) => {
        const a = (2 * Math.PI * i) / DOTS - Math.PI / 2;
        return <View key={i} style={[styles.dot, { left: 36 + R * Math.cos(a) - 3, top: 36 + R * Math.sin(a) - 3, backgroundColor: i < filled ? '#F2B36B' : 'rgba(255,255,255,0.22)' }]} />;
      })}
      <Text style={styles.ringText}>
        {done}/{total}
      </Text>
    </View>
  );
}

function Tool({ icon, tint, fg, title, sub, href }: { icon: IconName; tint: string; fg: string; title: string; sub: string; href: Href }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href)} style={styles.tool}>
      <View style={[styles.toolIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={20} color={fg} />
      </View>
      <Text style={styles.toolTitle}>{title}</Text>
      <Text style={styles.toolSub}>{sub}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: colors.primary },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
  search: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: colors.hero, borderRadius: 22, padding: 18, gap: 12 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroKicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: '#CFE5DF' },
  heroPill: { fontSize: 12, fontWeight: '700', color: colors.accent, backgroundColor: '#FCE3C7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  heroSub: { fontSize: 13.5, color: '#D7EAE4' },
  heroBtn: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  heroBtnWhite: { backgroundColor: '#FFFFFF' },
  heroBtnWhiteText: { fontSize: 15, fontWeight: '700', color: colors.hero },
  heroBtnOutline: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)' },
  heroBtnOutlineText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  heroNote: { fontSize: 12.5, color: '#CFE5DF' },
  ring: { width: 72, height: 72 },
  dot: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },
  ringText: { position: 'absolute', width: 72, top: 26, textAlign: 'center', fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  section: { fontSize: 19, fontWeight: '800', color: colors.text, marginTop: 6 },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  row: { flexDirection: 'row', gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tool: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 4, minHeight: 128 },
  toolIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  toolTitle: { fontSize: 15.5, fontWeight: '800', color: colors.text },
  toolSub: { fontSize: 12.5, lineHeight: 17, color: colors.textMuted },
  later: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, opacity: 0.85 },
  laterTitle: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  laterSub: { fontSize: 12.5, color: colors.textMuted },
  laterPill: { fontSize: 12, fontWeight: '700', color: colors.textMuted, backgroundColor: '#EEF0EC', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { flex: 1, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, paddingVertical: 10, paddingHorizontal: 10, minHeight: 64 },
  stageCount: { fontSize: 20, fontWeight: '800', color: colors.text },
  stageLabel: { fontSize: 12, color: colors.textMuted },
  list: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemSub: { fontSize: 12.5, color: colors.textMuted },
  stagePill: { fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  pulse: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 2 },
  pulseName: { fontSize: 14, fontWeight: '700', color: colors.text },
  pulseAvg: { fontSize: 28, fontWeight: '800', color: colors.text },
  pulseSub: { fontSize: 12.5, color: colors.textMuted },
  tip: { flexDirection: 'row', gap: 12, backgroundColor: colors.accentTint, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#F2D3B6' },
  tipIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FCE3C7', alignItems: 'center', justifyContent: 'center' },
  tipText: { fontSize: 14, lineHeight: 20, color: colors.text },
  tipLink: { fontSize: 14, fontWeight: '800', color: colors.accent, paddingVertical: 4 },
});
