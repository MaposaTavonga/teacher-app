import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { LearnerListInput } from '@/components/learner-list-input';
import { Card, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import type { NewLearner } from '@/lib/class-list';
import { addLearners, removeLearner, renameClass } from '@/lib/classes';
import { loadClassLearners, type ClassLearner } from '@/lib/register';

export default function ManageClassScreen() {
  const { classId, className = '' } = useLocalSearchParams<{ classId: string; className?: string }>();
  const [current, setCurrent] = useState<ClassLearner[] | null>(null);
  const [name, setName] = useState(className);
  const [savedName, setSavedName] = useState(className);
  const [newLearners, setNewLearners] = useState<NewLearner[]>([]);
  const [inputKey, setInputKey] = useState(0); // remount to clear the input after adding
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setCurrent(await loadClassLearners(classId));
    } catch (e: any) {
      setError(e.message);
    }
  }, [classId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const msg = await fn();
      if (msg) setMessage(msg);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  function confirmRemove(l: ClassLearner) {
    Alert.alert(`Remove ${l.name}?`, 'They leave this class. Their marks and attendance are kept.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(`rm:${l.id}`, async () => removeLearner(classId!, l.id).then(() => `${l.name} removed.`)) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="Manage class" subtitle={savedName} />

        <Field label="Class name" value={name} onChangeText={setName} />
        {name.trim() !== savedName && name.trim() !== '' && (
          <Button
            title="Save name"
            variant="secondary"
            loading={busy === 'name'}
            onPress={() =>
              run('name', async () => {
                await renameClass(classId!, name.trim());
                setSavedName(name.trim());
                return 'Name saved.';
              })
            }
          />
        )}

        <SectionTitle>Add learners</SectionTitle>
        <LearnerListInput key={inputKey} onChange={setNewLearners} />
        {newLearners.length > 0 && (
          <Button
            title={`Add ${newLearners.length} learner${newLearners.length === 1 ? '' : 's'}`}
            loading={busy === 'add'}
            onPress={() =>
              run('add', async () => {
                const n = await addLearners(classId!, newLearners);
                setNewLearners([]);
                setInputKey((k) => k + 1);
                return `${n} learner${n === 1 ? '' : 's'} added.`;
              })
            }
          />
        )}

        {error && <ErrorText>{error}</ErrorText>}
        {message && <Text style={styles.message}>{'✓'} {message}</Text>}

        <SectionTitle>In this class{current ? ` · ${current.length}` : ''}</SectionTitle>
        {!current && <ActivityIndicator color={colors.primary} />}
        {current?.length === 0 && <Muted>No learners yet.</Muted>}
        {current && current.length > 0 && (
          <Card style={{ paddingVertical: 4 }}>
            {current.map((l, i) => (
              <View key={l.id} style={[styles.row, i > 0 && styles.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{l.name}</Text>
                  <Text style={styles.sub}>{l.learnerNumber ?? 'No learner number'}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${l.name}`}
                  onPress={() => confirmRemove(l)}
                  disabled={busy === `rm:${l.id}`}
                  style={styles.iconBtn}>
                  {busy === `rm:${l.id}` ? <ActivityIndicator color={colors.textMuted} /> : <Ionicons name="person-remove-outline" size={20} color={colors.textMuted} />}
                </Pressable>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 6 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
