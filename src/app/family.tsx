import { useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, Pill, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { redeemCode, shareParentCode } from '@/lib/family';

/**
 * Learner and parent home (first version). Learners see their classes and
 * their parent code; parents see their children. Marks and reports come later.
 */
export default function FamilyHome() {
  const { family, refreshFamily, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const learner = family?.learner ?? null;
  const isParent = !learner;

  async function join() {
    if (!code.trim()) return setError('Enter a code.');
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const r = await redeemCode(code);
      setCode('');
      setMessage(
        r.kind === 'class'
          ? `You've joined ${r.name}.`
          : r.status === 'linked'
            ? `You're linked to ${r.name}.`
            : `Your request to follow ${r.name} was sent to the teacher.`
      );
      await refreshFamily();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await refreshFamily();
              setRefreshing(false);
            }}
          />
        }>
        <Text style={styles.title}>{learner ? `Hi ${learner.name}` : 'Hello'}</Text>

        {learner && (
          <>
            <SectionTitle>My classes</SectionTitle>
            <Card>
              {learner.classes.length === 0 ? (
                <Muted>You're not in a class right now.</Muted>
              ) : (
                learner.classes.map((c) => (
                  <Text key={c} style={styles.item}>
                    {c}
                  </Text>
                ))
              )}
            </Card>

            <SectionTitle>My parent code</SectionTitle>
            <View style={styles.codeCard}>
              {learner.parentJoined ? (
                <Pill text="Your parent has joined" tone="good" />
              ) : (
                <Text style={styles.codeHint}>Give this code to your parent or guardian so they can follow your progress.</Text>
              )}
              <Text style={styles.code} selectable>
                {learner.parentCode ?? '—'}
              </Text>
              {learner.parentCode && (
                <Button title="Send to my parent" onPress={() => shareParentCode(learner.name, learner.parentCode!).catch((e) => setError(e.message))} />
              )}
            </View>
          </>
        )}

        {isParent && (
          <>
            <SectionTitle>My children</SectionTitle>
            <Card>
              {family?.children.length === 0 && family?.waiting.length === 0 && <Muted>No children linked yet.</Muted>}
              {family?.children.map((c) => (
                <View key={c.name} style={styles.childRow}>
                  <Text style={[styles.item, { flex: 1 }]}>{c.name}</Text>
                  <Pill text="Linked" tone="good" />
                </View>
              ))}
              {family?.waiting.map((n) => (
                <View key={n} style={styles.childRow}>
                  <Text style={[styles.item, { flex: 1 }]}>{n}</Text>
                  <Pill text="Teacher still to confirm" tone="warn" />
                </View>
              ))}
            </Card>
            <Muted>Marks and progress reports will show here soon.</Muted>
          </>
        )}

        <SectionTitle>{learner ? 'Join another class' : 'Add another child'}</SectionTitle>
        <Field
          label={learner ? 'Class code' : "Your child's parent code"}
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={learner ? 'e.g. K7QM4P' : 'e.g. K7QM-4PXR'}
        />
        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}
        <Button title="Continue" onPress={join} loading={busy} />

        <View style={{ height: 12 }} />
        <Button title="Log out" variant="secondary" onPress={signOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  item: { fontSize: 16, color: colors.text, paddingVertical: 4 },
  childRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeCard: { backgroundColor: colors.primaryTint, borderRadius: 18, padding: 18, gap: 10, alignItems: 'center' },
  codeHint: { fontSize: 14, color: colors.primaryDark, textAlign: 'center' },
  code: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 4,
    color: colors.primaryDark,
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
  },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
