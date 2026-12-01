import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { parseNumber } from '@/lib/numbers';
import { loadPaper, publishPaper, type PaperDetail } from '@/lib/papers';
import { balance } from '@/lib/paper-rules';

export default function PublishPaper() {
  const { paperId } = useLocalSearchParams<{ paperId: string }>();
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [classes, setClasses] = useState<string[]>([]);
  const [pass, setPass] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paperId) return;
    loadPaper(paperId)
      .then((p) => {
        setPaper(p);
        setClasses(p.classIds.filter((id) => p.classOptions.some((c) => c.id === id)));
      })
      .catch((e) => setError(e.message));
  }, [paperId]);

  async function publish() {
    if (!paper) return;
    setError(null);
    const p = parseNumber(pass);
    if (!classes.length) return setError('Choose at least one class.');
    if (p === null || p < 0 || p > 100) return setError('Enter a pass mark from 0 to 100.');
    setSaving(true);
    try {
      const id = await publishPaper(paper.id, classes, p);
      router.dismissTo({ pathname: '/tasks/[assessmentId]', params: { assessmentId: id } });
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  }

  if (!paper) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Use as assessment" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const b = balance(paper.questions, paper.targetMarks, paper.levels);
  const noMemo = paper.questions.filter((q) => !q.memo).length;
  const noTopic = paper.questions.filter((q) => !q.topicId).length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="Use as assessment" subtitle={paper.title} />
        <Muted>
          The paper becomes an assessment with {paper.questions.length} questions ({b.allocated} marks), numbered like the paper. You capture marks per question, and results and topic
          analysis follow automatically.
        </Muted>

        {(b.allocated !== b.target || noMemo > 0 || noTopic > 0) && (
          <Card style={{ backgroundColor: colors.accentTint, borderColor: colors.accentTint }}>
            {b.allocated !== b.target && <Muted>{`The questions add up to ${b.allocated}, not the planned ${b.target}. The assessment will be out of ${b.allocated}.`}</Muted>}
            {noTopic > 0 && <Muted>{`${noTopic} question${noTopic > 1 ? 's have' : ' has'} no topic, so they won't show in topic analysis.`}</Muted>}
            {noMemo > 0 && <Muted>{`${noMemo} question${noMemo > 1 ? 's have' : ' has'} no memo answer yet.`}</Muted>}
          </Card>
        )}

        <SectionTitle>Classes writing it</SectionTitle>
        <View style={styles.wrap}>
          {paper.classOptions.map((c) => (
            <Chip key={c.id} label={c.name} selected={classes.includes(c.id)} onPress={() => setClasses(classes.includes(c.id) ? classes.filter((x) => x !== c.id) : [...classes, c.id])} />
          ))}
        </View>

        <Field label="Pass mark (%)" value={pass} onChangeText={setPass} keyboardType="decimal-pad" />

        {error && <ErrorText>{error}</ErrorText>}
        <Button title="Create the assessment" onPress={publish} loading={saving} />
        <Muted>After this, the questions are locked so marks stay correct. You can still export the paper and memo.</Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
