import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { loadContacts, openClassChat, startDirectChat, type Contacts, type PersonKind } from '@/lib/chat';

export default function NewChat() {
  const [contacts, setContacts] = useState<Contacts | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadContacts()
      .then(setContacts)
      .catch((e) => setError(e.message));
  }, []);

  async function open(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError(null);
    try {
      const id = await fn();
      router.replace({ pathname: '/chat/[conversationId]', params: { conversationId: id } });
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  }

  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const people = (kind: PersonKind) => contacts?.people.filter((p) => p.kind === kind && (match(p.name) || match(p.note ?? ''))) ?? [];
  const me = contacts?.myKind;
  const sections: { title: string; kind: PersonKind }[] =
    me === 'teacher'
      ? [
          { title: 'Teachers', kind: 'teacher' },
          { title: 'Learners', kind: 'learner' },
          { title: 'Parents', kind: 'parent' },
        ]
      : me === 'learner'
        ? [
            { title: 'My teachers', kind: 'teacher' },
            { title: 'Classmates', kind: 'learner' },
          ]
        : [{ title: "My child's teachers", kind: 'teacher' }];
  const classes = contacts?.classes.filter((c) => match(c.name)) ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="New chat" />
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search names or classes" placeholderTextColor={colors.textMuted} style={styles.searchInput} />
        </View>
        {error && <ErrorText>{error}</ErrorText>}
        {!contacts && !error && <ActivityIndicator color={colors.primary} />}

        {classes.length > 0 && (
          <>
            <Text style={styles.section}>Class groups</Text>
            <View style={styles.list}>
              {classes.map((c, i) => (
                <Pressable key={c.id} accessibilityRole="button" onPress={() => open(`c${c.id}`, () => openClassChat(c.id))} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={[styles.avatar, { backgroundColor: colors.purpleTint }]}>
                    <Ionicons name="people" size={18} color={colors.purple} />
                  </View>
                  <Text style={styles.name}>{c.name}</Text>
                  {busy === `c${c.id}` && <ActivityIndicator color={colors.primary} />}
                </Pressable>
              ))}
            </View>
          </>
        )}

        {sections.map((s) => {
          const list = people(s.kind);
          if (!list.length) return null;
          return (
            <View key={s.kind} style={{ gap: 8 }}>
              <Text style={styles.section}>{s.title}</Text>
              <View style={styles.list}>
                {list.map((p, i) => (
                  <Pressable key={p.id} accessibilityRole="button" onPress={() => open(p.id, () => startDirectChat(p.id))} style={[styles.row, i > 0 && styles.divider]}>
                    <View style={styles.avatar}>
                      <Text style={styles.initials}>
                        {p.name
                          .split(' ')
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{p.name}</Text>
                      {p.note ? <Text style={styles.note}>{p.note}</Text> : null}
                    </View>
                    {busy === p.id && <ActivityIndicator color={colors.primary} />}
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}

        {contacts && !classes.length && !contacts.people.length && <Muted>Nobody to chat with yet. People show here once they've joined your classes.</Muted>}
        {me === 'teacher' && <Muted>Chats with learners are kept by the school, and the learner's parent can read them.</Muted>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, minHeight: 46 },
  searchInput: { flex: 1, fontSize: 15.5, color: colors.text },
  section: { fontSize: 15, fontWeight: '700', color: colors.textMuted },
  list: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 13, fontWeight: '800', color: colors.primaryDark },
  name: { flex: 1, fontSize: 15.5, fontWeight: '600', color: colors.text },
  note: { fontSize: 12.5, color: colors.textMuted },
});
