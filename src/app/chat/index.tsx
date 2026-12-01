import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { chatTime, KIND_LABEL, myChats, type ChatSummary } from '@/lib/chat';

export default function ChatList() {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setChats(await myChats());
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 10000);
      return () => clearInterval(t);
    }, [load])
  );

  const own = chats?.filter((c) => !c.readOnly) ?? [];
  const children = chats?.filter((c) => c.readOnly) ?? [];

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
        <BackHeader title="Chats" />
        <Button title="+ New chat" onPress={() => router.push('/chat/new')} />
        {error && <ErrorText>{error}</ErrorText>}
        {!chats && !error && <ActivityIndicator color={colors.primary} />}
        {chats?.length === 0 && <Muted>No chats yet. Start one with a class group or a person.</Muted>}

        {own.length > 0 && (
          <View style={styles.list}>
            {own.map((c, i) => (
              <Row key={c.id} c={c} first={i === 0} />
            ))}
          </View>
        )}

        {children.length > 0 && (
          <>
            <Text style={styles.section}>Your child's chats with teachers</Text>
            <Muted>You can read these, but not reply. Start your own chat with a teacher above.</Muted>
            <View style={styles.list}>
              {children.map((c, i) => (
                <Row key={c.id} c={c} first={i === 0} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ c, first }: { c: ChatSummary; first: boolean }) {
  const icon = c.kind === 'class' ? 'people' : c.readOnly ? 'eye-outline' : 'person';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/chat/[conversationId]', params: { conversationId: c.id } })}
      style={[styles.row, !first && styles.divider]}>
      <View style={[styles.avatar, c.kind === 'class' && { backgroundColor: colors.purpleTint }]}>
        <Ionicons name={icon} size={20} color={c.kind === 'class' ? colors.purple : colors.primaryDark} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.top}>
          <Text style={[styles.title, c.unread > 0 && { fontWeight: '800' }]} numberOfLines={1}>
            {c.title}
          </Text>
          <Text style={styles.time}>{chatTime(c.lastAt)}</Text>
        </View>
        <View style={styles.top}>
          <Text style={[styles.last, c.unread > 0 && { color: colors.text, fontWeight: '600' }]} numberOfLines={1}>
            {c.kind === 'class' ? 'Class group · ' : c.otherKind && !c.readOnly ? `${KIND_LABEL[c.otherKind]} · ` : ''}
            {c.last ?? ''}
          </Text>
          {c.unread > 0 && !c.readOnly && <Text style={styles.badge}>{c.unread}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  section: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 8 },
  list: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15.5, fontWeight: '600', color: colors.text },
  time: { fontSize: 12, color: colors.textMuted },
  last: { flex: 1, fontSize: 13.5, color: colors.textMuted },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: colors.accent, color: '#FFF', fontSize: 11, fontWeight: '800', textAlign: 'center', lineHeight: 20, overflow: 'hidden' },
});
