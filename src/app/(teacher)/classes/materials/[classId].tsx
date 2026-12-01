import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Card, Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { prettyDate } from '@/lib/dates';
import { addMaterial, deleteMaterial, kindLabel, listMaterials, MATERIAL_KINDS, openStudyMaterial, pickStudyFile, type Material, type MaterialKind, type PickedFile } from '@/lib/learner';
import { supabase } from '@/lib/supabase';

export default function StudyMaterialScreen() {
  const { classId, className = 'Class' } = useLocalSearchParams<{ classId: string; className?: string }>();
  const [items, setItems] = useState<Material[] | null>(null);
  const [topics, setTopics] = useState<{ id: string; name: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<MaterialKind>('notes');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setItems(await listMaterials(classId));
      const c = await supabase.from('classes').select('subject_id, grade').eq('id', classId).maybeSingle();
      if (c.data) {
        const t = await supabase.from('topics').select('id, name').eq('subject_id', (c.data as any).subject_id).eq('grade', (c.data as any).grade).order('name');
        setTopics(((t.data ?? []) as any[]).map((x) => ({ id: x.id, name: x.name })));
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [classId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function choose() {
    await run('pick', async () => {
      const f = await pickStudyFile();
      if (!f) return;
      setFile(f);
      if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    });
  }

  async function save() {
    await run('save', async () => {
      await addMaterial({ classId: classId!, title, kind: mode === 'link' && kind === 'notes' ? 'link' : kind, topicId, file: mode === 'file' ? file : null, url: mode === 'link' ? url : null });
      setAdding(false);
      setFile(null);
      setUrl('');
      setTitle('');
      setTopicId(null);
      await load();
    });
  }

  function remove(m: Material) {
    Alert.alert(`Remove "${m.title}"?`, 'Learners will no longer see it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(`del-${m.id}`, async () => { await deleteMaterial(m); await load(); }) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="Study material" subtitle={className} />
        <Muted>Notes, worksheets, past papers and videos for learners in this class. Link them to a topic and learners see them next to that topic.</Muted>

        {!adding ? (
          <Button title="+ Share material" onPress={() => setAdding(true)} />
        ) : (
          <Card>
            <View style={styles.wrap}>
              <Chip label="File" selected={mode === 'file'} onPress={() => setMode('file')} />
              <Chip label="Link (video, website)" selected={mode === 'link'} onPress={() => setMode('link')} />
            </View>
            {mode === 'file' ? (
              <Button title={file ? `Chosen: ${file.name}` : 'Choose a file (PDF, photo, Word…)'} variant="secondary" onPress={choose} loading={busy === 'pick'} />
            ) : (
              <Field label="Link" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
            )}
            <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Factorising trinomials notes" />
            <SectionTitle>Type</SectionTitle>
            <View style={styles.wrap}>
              {MATERIAL_KINDS.map((k) => (
                <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />
              ))}
            </View>
            {topics.length > 0 && (
              <>
                <SectionTitle>Topic (optional)</SectionTitle>
                <View style={styles.wrap}>
                  {topics.map((t) => (
                    <Chip key={t.id} label={t.name} selected={topicId === t.id} onPress={() => setTopicId(topicId === t.id ? null : t.id)} />
                  ))}
                </View>
              </>
            )}
            {error && <ErrorText>{error}</ErrorText>}
            <Button title="Share with the class" onPress={save} loading={busy === 'save'} />
            <Button title="Cancel" variant="secondary" onPress={() => setAdding(false)} />
          </Card>
        )}

        {!adding && error && <ErrorText>{error}</ErrorText>}
        {!items && <ActivityIndicator color={colors.primary} />}
        {items?.length === 0 && <Muted>Nothing shared yet.</Muted>}
        {items && items.length > 0 && (
          <Card style={{ paddingVertical: 4 }}>
            {items.map((m, i) => (
              <View key={m.id} style={[styles.row, i > 0 && styles.divider]}>
                <Pressable accessibilityRole="button" onPress={() => run(`open-${m.id}`, () => openStudyMaterial(m))} style={styles.main}>
                  <Ionicons name={m.url ? 'link-outline' : 'document-text-outline'} size={22} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{m.title}</Text>
                    <Text style={styles.sub}>
                      {kindLabel(m.kind)}
                      {m.topic ? ` · ${m.topic}` : ''} · {prettyDate(m.createdAt.slice(0, 10))}
                    </Text>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${m.title}`} onPress={() => remove(m)} style={styles.icon}>
                  {busy === `del-${m.id}` ? <ActivityIndicator color={colors.textMuted} /> : <Ionicons name="trash-outline" size={20} color={colors.textMuted} />}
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
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12.5, color: colors.textMuted },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
