import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { loadClassDetail, type ClassDetail } from '@/lib/classes';
import { loadClassJoining, type ClassJoining } from '@/lib/family';
import { todayLocal } from '@/lib/dates';

type Filter = 'all' | 'missing';

export default function ClassDetailScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const today = todayLocal();
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [family, setFamily] = useState<ClassJoining | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!classId) return;
      loadClassDetail(classId, today)
        .then((d) => {
          setDetail(d);
          setError(null);
        })
        .catch((e) => setError(e.message));
      // Family codes load separately so the class still opens if this fails.
      loadClassJoining(classId)
        .then(setFamily)
        .catch(() => setFamily(null));
    }, [classId, today])
  );

  const missingCount = detail?.learners.filter((l) => l.missedRecently >= 2).length ?? 0;
  const rows = useMemo(
    () => (detail ? (filter === 'all' ? detail.learners : detail.learners.filter((l) => l.missedRecently >= 2)) : []),
    [detail, filter]
  );

  if (!detail) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.content}>
          <BackHeader title="Class" />
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View style={{ gap: 14, marginBottom: 6 }}>
      <BackHeader title={detail.name} subtitle={`${detail.learners.length} learners`} />

      <View style={styles.topicCard}>
        <Text style={styles.topicLabel}>{detail.weekNumber ? `WEEK ${detail.weekNumber} TOPIC` : 'THIS WEEK'}</Text>
        <Text style={styles.topicName}>{detail.topicName ?? 'No ATP topic set'}</Text>
      </View>

      <View style={styles.stats}>
        <Stat value={detail.learners.length} label="Learners" />
        <Stat value={detail.lessonsRecently} label="Registers (2 wks)" />
        <Stat value={missingCount} label="Missing lessons" warn={missingCount > 0} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/classes/codes/[classId]', params: { classId: detail.id, className: detail.name } })}
        style={styles.familyCard}>
        <View style={styles.familyIcon}>
          <Ionicons name="key-outline" size={20} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.familyTitle}>{family ? `Class code · ${family.code}` : 'Class code'}</Text>
          <Text style={styles.sub}>
            {!family
              ? 'Learners join with a code'
              : `${family.rows.length} in class · ${family.parentsJoined} parents joined${family.open ? '' : ' · joining off'}`}
          </Text>
        </View>
        {family && family.requests.length > 0 && (
          <View style={[styles.badge, styles.badgeWarn]}>
            <Text style={[styles.badgeText, { color: colors.warning }]}>{family.requests.length} waiting</Text>
          </View>
        )}
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/classes/materials/[classId]', params: { classId: detail.id, className: detail.name } })}
        style={styles.familyCard}>
        <View style={styles.familyIcon}>
          <Ionicons name="library-outline" size={20} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.familyTitle}>Study material</Text>
          <Text style={styles.sub}>Share notes, worksheets and videos with learners</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/classes/manage/[classId]', params: { classId: detail.id, className: detail.name } })}
        style={styles.familyCard}>
        <View style={styles.familyIcon}>
          <Ionicons name="person-add-outline" size={20} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.familyTitle}>Manage class</Text>
          <Text style={styles.sub}>Rename the class, or add learners yourself</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <View style={styles.filters}>
        <FilterChip label={`All ${detail.learners.length}`} on={filter === 'all'} onPress={() => setFilter('all')} />
        <FilterChip label={`Missing lessons · ${missingCount}`} on={filter === 'missing'} onPress={() => setFilter('missing')} />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={rows}
        keyExtractor={(l) => l.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<Muted>{filter === 'missing' ? 'Nobody has missed 2+ lessons in the last 2 weeks.' : 'No learners in this class yet.'}</Muted>}
        contentContainerStyle={styles.content}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/classes/learner/[learnerId]', params: { learnerId: item.id } })}
            style={styles.row}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(item.name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.sub}>
                {item.learnerNumber ?? 'No learner number'}
                {item.lateRecently > 0 ? ` · late ${item.lateRecently}x` : ''}
              </Text>
            </View>
            {item.missedRecently > 0 && (
              <View style={[styles.badge, item.missedRecently >= 2 ? styles.badgeWarn : styles.badgeSoft]}>
                <Text style={[styles.badgeText, { color: item.missedRecently >= 2 ? colors.warning : colors.text }]}>
                  {item.missedRecently} missed
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Stat({ value, label, warn }: { value: number; label: string; warn?: boolean }) {
  return (
    <View style={[styles.stat, warn && { backgroundColor: colors.warningTint, borderColor: colors.warningTint }]}>
      <Text style={[styles.statValue, warn && { color: colors.warning }]}>{value}</Text>
      <Text style={[styles.statLabel, warn && { color: colors.warning }]}>{label}</Text>
    </View>
  );
}

function FilterChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 8, paddingBottom: 40 },
  topicCard: { backgroundColor: colors.primaryTint, borderRadius: 14, padding: 14, gap: 4 },
  topicLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.primaryDark },
  topicName: { fontSize: 16, fontWeight: '700', color: colors.primaryDark },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12 },
  statValue: { fontSize: 22, fontWeight: '700', color: colors.text },
  statLabel: { fontSize: 12, color: colors.textMuted },
  familyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, minHeight: 60 },
  familyIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  familyTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  filters: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, minHeight: 60 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  badge: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  badgeWarn: { backgroundColor: colors.warningTint },
  badgeSoft: { backgroundColor: '#EEF0EC' },
  badgeText: { fontSize: 12, fontWeight: '700' },
});
