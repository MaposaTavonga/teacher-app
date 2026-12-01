import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorText, Muted } from '@/components/ui';
import { ChatButton } from '@/components/chat-button';
import { colors } from '@/constants/colors';
import { loadClassSummaries, type ClassSummary } from '@/lib/classes';
import { todayLocal } from '@/lib/dates';

export default function ClassesScreen() {
  const today = todayLocal();
  const [classes, setClasses] = useState<ClassSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setClasses(await loadClassSummaries(today));
    } catch (e: any) {
      setError(e.message);
    }
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.primary}
          />
        }>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { flex: 1 }]}>My classes</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/classes/new')} style={styles.newBtn}>
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.newText}>New class</Text>
          </Pressable>
          <ChatButton />
        </View>
        {error && <ErrorText>{error}</ErrorText>}
        {!classes && !error && <ActivityIndicator color={colors.primary} />}
        {classes?.length === 0 && <Muted>No classes yet. Tap New class to create one and add your learners.</Muted>}

        {classes?.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/classes/[classId]', params: { classId: c.id } })}
            style={styles.card}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{c.name}</Text>
                <Text style={styles.cardSub}>
                  {c.learnerCount} learners
                  {c.weekNumber ? ` · Week ${c.weekNumber}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
            {c.topics[0] && <Text style={styles.topic}>This week: {c.topics[0].name}</Text>}
            <View style={styles.tags}>
              {c.registerTakenToday ? (
                <Tag text={c.absentToday === 0 ? 'Register done · all present' : `Register done · ${c.absentToday} absent`} kind="ok" />
              ) : (
                <Tag text="Register not taken today" kind="warn" />
              )}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tag({ text, kind }: { text: string; kind: 'ok' | 'warn' }) {
  const ok = kind === 'ok';
  return (
    <View style={[styles.tag, { backgroundColor: ok ? colors.primaryTint : colors.warningTint }]}>
      <Text style={[styles.tagText, { color: ok ? colors.primaryDark : colors.warning }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.primary },
  newText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 16, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 14, color: colors.textMuted },
  topic: { fontSize: 14, color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  tagText: { fontSize: 12, fontWeight: '700' },
});
