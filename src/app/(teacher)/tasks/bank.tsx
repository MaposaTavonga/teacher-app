import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelBadge } from '@/components/paper-ui';
import { StudioTop } from '@/components/studio-top';
import { Chip } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { loadBank, loadBankScopes, type BankQuestion } from '@/lib/papers';
import { levelsFor } from '@/lib/paper-rules';

type Scope = { subjectId: string; grade: number; label: string };

export default function QuestionBank() {
  const [scopes, setScopes] = useState<Scope[] | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [bank, setBank] = useState<BankQuestion[] | null>(null);
  const [topic, setTopic] = useState<string>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadBankScopes()
      .then((s) => {
        setScopes(s);
        setScope(s[0] ?? null);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!scope) return;
    setBank(null);
    setTopic('all');
    loadBank(scope.subjectId, scope.grade)
      .then(setBank)
      .catch((e) => setError(e.message));
  }, [scope]);

  const levels = scope ? levelsFor(scope.label, scope.grade) : [];
  const byTopic = new Map<string, { name: string; count: number; marks: number }>();
  for (const q of bank ?? []) {
    const key = q.topicId ?? 'none';
    const t = byTopic.get(key) ?? { name: q.topicName ?? 'No topic', count: 0, marks: 0 };
    t.count++;
    t.marks += q.marks;
    byTopic.set(key, t);
  }
  const shown = (bank ?? []).filter((q) => topic === 'all' || (q.topicId ?? 'none') === topic);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <StudioTop kicker="QUESTION BANK" title="Your questions" subtitle="Every question you write in a paper, by topic. Reuse them with From bank." />

        {scopes && scopes.length > 1 && (
          <View style={styles.wrap}>
            {scopes.map((s) => (
              <Chip key={`${s.subjectId}:${s.grade}`} label={s.label} selected={scope?.subjectId === s.subjectId && scope?.grade === s.grade} onPress={() => setScope(s)} />
            ))}
          </View>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        {scope && !bank && !error && <ActivityIndicator color={colors.primary} />}

        {bank?.length === 0 && (
          <>
            <Muted>No questions yet for {scope?.label}. Set a paper and its questions are saved here automatically.</Muted>
            <Button title="Set a paper" onPress={() => router.push('/tasks/papers/new')} />
          </>
        )}

        {bank && bank.length > 0 && (
          <>
            <View style={styles.wrap}>
              <Chip label={`All · ${bank.length}`} selected={topic === 'all'} onPress={() => setTopic('all')} />
              {[...byTopic.entries()].map(([id, t]) => (
                <Chip key={id} label={`${t.name} · ${t.count}`} selected={topic === id} onPress={() => setTopic(id)} />
              ))}
            </View>
            {shown.map((q) => (
              <Pressable key={q.id} accessibilityRole="button" onPress={() => setOpen(open === q.id ? null : q.id)} style={styles.card}>
                <View style={styles.row}>
                  <Text style={[styles.text, { flex: 1 }]}>{q.text}</Text>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Text style={styles.marks}>({q.marks})</Text>
                    <LevelBadge level={q.level} levels={levels} />
                  </View>
                </View>
                <Text style={styles.sub}>
                  {q.topicName ?? 'No topic'} · {q.paperTitle}
                </Text>
                {open === q.id && <Text style={styles.memo}>{q.memo ? `Memo: ${q.memo}` : 'No memo answer.'}</Text>}
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 10, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, gap: 6 },
  row: { flexDirection: 'row', gap: 10 },
  text: { fontSize: 14.5, lineHeight: 20, color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  marks: { fontSize: 14, fontWeight: '700', color: colors.text },
  memo: { fontSize: 13.5, color: colors.primaryDark, backgroundColor: colors.primaryTint, borderRadius: 10, padding: 10, overflow: 'hidden' },
});
