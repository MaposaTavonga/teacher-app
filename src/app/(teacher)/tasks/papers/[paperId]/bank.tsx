import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { LevelBadge } from '@/components/paper-ui';
import { Chip } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { addFromBank, loadBank, loadPaper, type BankQuestion, type PaperDetail } from '@/lib/papers';

export default function BankPicker() {
  const { paperId, sectionId } = useLocalSearchParams<{ paperId: string; sectionId: string }>();
  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [bank, setBank] = useState<BankQuestion[] | null>(null);
  const [topic, setTopic] = useState<string | 'all'>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paperId) return;
    loadPaper(paperId)
      .then(async (p) => {
        setPaper(p);
        // Leave out questions already in this paper.
        const inPaper = new Set(p.questions.map((q) => `${q.text.trim().toLowerCase()}|${q.marks}`));
        const all = await loadBank(p.subjectId, p.grade);
        setBank(all.filter((q) => q.paperId !== p.id && !inPaper.has(`${q.text.trim().toLowerCase()}|${q.marks}`)));
      })
      .catch((e) => setError(e.message));
  }, [paperId]);

  const topics = [...new Map((bank ?? []).filter((q) => q.topicId).map((q) => [q.topicId!, q.topicName ?? ''])).entries()];
  const shown = (bank ?? []).filter((q) => topic === 'all' || q.topicId === topic);
  const chosen = (bank ?? []).filter((q) => picked.has(q.id));
  const marks = chosen.reduce((n, q) => n + q.marks, 0);

  function toggle(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  }

  async function add() {
    if (!paper || !sectionId || !chosen.length) return;
    setSaving(true);
    try {
      await addFromBank(paper, sectionId, chosen);
      router.back();
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackHeader title="From your bank" subtitle={paper?.subjectGrade} />
        {error && <ErrorText>{error}</ErrorText>}
        {!bank && !error && <ActivityIndicator color={colors.primary} />}
        {bank?.length === 0 && <Muted>No other questions for this subject and grade yet. Questions you write in any paper land here.</Muted>}

        {topics.length > 0 && (
          <View style={styles.wrap}>
            <Chip label="All topics" selected={topic === 'all'} onPress={() => setTopic('all')} />
            {topics.map(([id, name]) => (
              <Chip key={id} label={name} selected={topic === id} onPress={() => setTopic(id)} />
            ))}
          </View>
        )}

        {shown.map((q) => {
          const on = picked.has(q.id);
          return (
            <Pressable key={q.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggle(q.id)} style={[styles.card, on && styles.cardOn]}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.primary : colors.textMuted} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.text}>{q.text}</Text>
                <Text style={styles.sub}>
                  {q.topicName ?? 'No topic'} · from {q.paperTitle}
                  {q.memo ? '' : ' · no memo'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={styles.marks}>({q.marks})</Text>
                {paper && <LevelBadge level={q.level} levels={paper.levels} />}
              </View>
            </Pressable>
          );
        })}

        {chosen.length > 0 && <Button title={`Add ${chosen.length} question${chosen.length > 1 ? 's' : ''} · ${marks} marks`} onPress={add} loading={saving} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 10, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { flexDirection: 'row', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12 },
  cardOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  text: { fontSize: 14.5, lineHeight: 20, color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  marks: { fontSize: 14, fontWeight: '700', color: colors.text },
});
