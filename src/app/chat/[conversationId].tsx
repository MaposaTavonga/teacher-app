import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorText } from '@/components/ui';
import { colors } from '@/constants/colors';
import {
  chatInfo,
  chatMessages,
  chatTime,
  KIND_LABEL,
  photoUrls,
  pickChatPhoto,
  removeMessage,
  reportMessage,
  sendMessage,
  setBlock,
  type ChatInfo,
  type ChatMessage,
} from '@/lib/chat';

export default function Conversation() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const [info, setInfo] = useState<ChatInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAt = useRef<string | null>(null);
  const list = useRef<FlatList<ChatMessage>>(null);

  const loadPhotos = useCallback(async (msgs: ChatMessage[]) => {
    const paths = msgs.map((m) => m.imagePath).filter((p): p is string => !!p);
    if (!paths.length) return;
    try {
      const u = await photoUrls(paths);
      setUrls((cur) => ({ ...cur, ...u }));
    } catch {
      /* photos stay as placeholders */
    }
  }, []);

  const poll = useCallback(async () => {
    if (!conversationId) return;
    try {
      const fresh = await chatMessages(conversationId, lastAt.current);
      if (fresh.length) {
        lastAt.current = fresh[fresh.length - 1].createdAt;
        setMessages((cur) => {
          const ids = new Set(cur.map((m) => m.id));
          return [...cur, ...fresh.filter((m) => !ids.has(m.id))];
        });
        loadPhotos(fresh);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [conversationId, loadPhotos]);

  const reloadAll = useCallback(async () => {
    if (!conversationId) return;
    lastAt.current = null;
    const all = await chatMessages(conversationId);
    lastAt.current = all.length ? all[all.length - 1].createdAt : null;
    setMessages(all);
    loadPhotos(all);
  }, [conversationId, loadPhotos]);

  useEffect(() => {
    if (!conversationId) return;
    chatInfo(conversationId)
      .then(setInfo)
      .catch((e) => setError(e.message));
    reloadAll().catch((e) => setError(e.message));
  }, [conversationId, reloadAll]);

  // New messages every few seconds while the chat is open.
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(poll, 4000);
      return () => clearInterval(t);
    }, [poll])
  );

  useEffect(() => {
    if (messages.length) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function send(imagePath?: string | null) {
    if (!conversationId || (!text.trim() && !imagePath)) return;
    setSending(true);
    setError(null);
    try {
      await sendMessage(conversationId, imagePath ? text.trim() : text, imagePath);
      setText('');
      await poll();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  function photo() {
    Alert.alert('Send a photo', undefined, [
      { text: 'Take photo', onPress: () => upload('camera') },
      { text: 'Choose from gallery', onPress: () => upload('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function upload(source: 'camera' | 'library') {
    if (!conversationId) return;
    setSending(true);
    setError(null);
    try {
      const path = await pickChatPhoto(conversationId, source);
      if (path) await send(path);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  function messageMenu(m: ChatMessage) {
    const options: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (!m.mine) {
      options.push({
        text: 'Report',
        style: 'destructive',
        onPress: () =>
          reportMessage(m.id)
            .then(() => Alert.alert('Reported', 'Thank you. The school will look at this message.'))
            .catch((e) => setError(e.message)),
      });
    }
    if (info?.isModerator && !m.removed) {
      options.push({ text: 'Remove for the class', style: 'destructive', onPress: () => removeMessage(m.id).then(reloadAll).catch((e) => setError(e.message)) });
    }
    if (!options.length) return;
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(m.mine ? 'Your message' : m.senderName, undefined, options);
  }

  function menu() {
    if (!info) return;
    const canBlock = info.kind === 'direct' && !info.readOnly && info.otherId && info.otherKind !== 'teacher';
    Alert.alert(info.title, undefined, [
      ...(canBlock
        ? [
            {
              text: info.blocked ? 'Unblock' : 'Block',
              style: 'destructive' as const,
              onPress: () =>
                setBlock(info.otherId!, !info.blocked)
                  .then(() => chatInfo(info.id).then(setInfo))
                  .catch((e) => setError(e.message)),
            },
          ]
        : []),
      { text: 'Close', style: 'cancel' as const },
    ]);
  }

  const notice = !info
    ? null
    : info.readOnly
      ? "You're reading your child's chat with their teacher. Only they can reply."
      : info.teacherLearner
        ? info.myKind === 'teacher'
          ? "This chat is kept by the school, and the learner's parent can read it."
          : 'Your parent can read this chat, and the school keeps it.'
        : info.kind === 'class'
          ? info.isModerator
            ? 'Class group. You can remove messages: press and hold a message.'
            : 'Class group. Your teacher can see and remove messages. Press and hold to report one.'
          : info.otherKind === 'learner' && info.myKind === 'learner'
            ? 'Be kind. Press and hold a message to report it, or use ⋯ to block.'
            : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.headerBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {info?.title ?? 'Chat'}
          </Text>
          <Text style={styles.headerSub}>{info ? (info.kind === 'class' ? 'Class group' : info.otherKind ? KIND_LABEL[info.otherKind] : '') : ''}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Chat options" onPress={menu} style={styles.headerBtn}>
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
        </Pressable>
      </View>
      {notice && <Text style={styles.notice}>{notice}</Text>}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.messages}
          ListEmptyComponent={<Text style={styles.empty}>{info?.canPost ? 'Say hello 👋' : 'No messages yet.'}</Text>}
          renderItem={({ item: m, index }) => {
            const prev = messages[index - 1];
            const showName = !m.mine && (info?.kind === 'class' || info?.readOnly) && prev?.senderId !== m.senderId;
            return (
              <Pressable onLongPress={() => messageMenu(m)} delayLongPress={350} style={[styles.bubbleRow, m.mine && !info?.readOnly && { justifyContent: 'flex-end' }]}>
                <View style={[styles.bubble, m.mine && !info?.readOnly ? styles.mine : styles.theirs, m.removed && styles.removed]}>
                  {showName && (
                    <Text style={styles.sender}>
                      {m.senderName}
                      {m.senderKind === 'teacher' ? ' · Teacher' : ''}
                    </Text>
                  )}
                  {m.removed && <Text style={styles.removedText}>Message removed by teacher</Text>}
                  {m.imagePath &&
                    (urls[m.imagePath] ? (
                      <Pressable onPress={() => Linking.openURL(urls[m.imagePath!])}>
                        <Image source={{ uri: urls[m.imagePath] }} style={styles.image} resizeMode="cover" accessibilityLabel="Photo" />
                      </Pressable>
                    ) : (
                      <View style={[styles.image, styles.imageLoading]}>
                        <ActivityIndicator color={colors.textMuted} />
                      </View>
                    ))}
                  {m.body ? <Text style={[styles.body, m.mine && !info?.readOnly && { color: '#FFFFFF' }]}>{m.body}</Text> : null}
                  <Text style={[styles.time, m.mine && !info?.readOnly && { color: '#CFE5DF' }]}>{chatTime(m.createdAt)}</Text>
                </View>
              </Pressable>
            );
          }}
        />

        {error && (
          <View style={{ paddingHorizontal: 16 }}>
            <ErrorText>{error}</ErrorText>
          </View>
        )}

        {info && info.canPost ? (
          <View style={styles.composer}>
            <Pressable accessibilityRole="button" accessibilityLabel="Send a photo" onPress={photo} disabled={sending} style={styles.iconBtn}>
              <Ionicons name="image-outline" size={24} color={colors.primary} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Message"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={4000}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={() => send()}
              disabled={sending || !text.trim()}
              style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.45 }]}>
              {sending ? <ActivityIndicator color="#FFF" /> : <Ionicons name="send" size={18} color="#FFFFFF" />}
            </Pressable>
          </View>
        ) : info && !info.readOnly ? (
          <Text style={styles.cannot}>{info.blocked ? 'You blocked this person. Unblock them with ⋯ to chat again.' : "You can't send messages in this chat."}</Text>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.card },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  headerSub: { fontSize: 12.5, color: colors.textMuted },
  notice: { fontSize: 12.5, color: colors.primaryDark, backgroundColor: colors.primaryTint, paddingHorizontal: 16, paddingVertical: 8, textAlign: 'center' },
  messages: { padding: 12, gap: 6, flexGrow: 1 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 40, fontSize: 15 },
  bubbleRow: { flexDirection: 'row' },
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 6 },
  removed: { backgroundColor: '#F1F3F0', borderColor: '#E3E7E2' },
  removedText: { fontSize: 13, fontStyle: 'italic', color: colors.textMuted },
  sender: { fontSize: 12, fontWeight: '700', color: colors.primary },
  body: { fontSize: 15.5, lineHeight: 21, color: colors.text },
  time: { fontSize: 10.5, color: colors.textMuted, alignSelf: 'flex-end' },
  image: { width: 220, height: 220, borderRadius: 12, backgroundColor: '#E8EBE7' },
  imageLoading: { alignItems: 'center', justifyContent: 'center' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, borderWidth: 1, borderColor: colors.inputBorder, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 15.5, color: colors.text, backgroundColor: colors.background },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  cannot: { textAlign: 'center', color: colors.textMuted, padding: 14, fontSize: 13.5 },
});
