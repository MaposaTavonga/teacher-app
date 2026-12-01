import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatButton } from '@/components/chat-button';
import { ErrorText } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { redeemCode } from '@/lib/family';
import { kindLabel, openStudyMaterial, type Material } from '@/lib/learner';
import { useLearner } from '@/lib/learner-context';

/** Scrollable learner screen with pull-to-refresh, a kicker and a title. */
export function LearnerScreen({ kicker, title, subtitle, children }: { kicker: string; title: string; subtitle?: string; children: ReactNode }) {
  const { data, error, refresh } = useLearner();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }>
        <View style={s.head}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.kicker}>{kicker}</Text>
            <Text style={s.title}>{title}</Text>
            {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
          </View>
          <ChatButton />
        </View>
        {error && <ErrorText>{error}</ErrorText>}
        {!data && !error ? <ActivityIndicator color={colors.primary} /> : data ? children : null}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Panel({ children, tone }: { children: ReactNode; tone?: 'warn' | 'hero' }) {
  return <View style={[s.panel, tone === 'warn' && s.warn, tone === 'hero' && s.hero]}>{children}</View>;
}

export function Bar({ percent, pass = 50 }: { percent: number | null; pass?: number }) {
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: `${Math.max(0, Math.min(100, percent ?? 0))}%`, backgroundColor: percent !== null && percent < pass ? colors.accent : colors.primary }]} />
    </View>
  );
}

export function MaterialRow({ m, first }: { m: Material; first?: boolean }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <Pressable accessibilityRole="button" onPress={() => openStudyMaterial(m).catch((e) => setErr(e.message))} style={[s.mat, !first && s.divider]}>
      <View style={s.matIcon}>
        <Ionicons name={m.kind === 'video' ? 'play-circle-outline' : m.url ? 'link-outline' : 'document-text-outline'} size={20} color={colors.primaryDark} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.matTitle}>{m.title}</Text>
        <Text style={s.matSub}>
          {kindLabel(m.kind)}
          {m.subject ? ` · ${m.subject}` : ''}
          {m.topic ? ` · ${m.topic}` : ''}
        </Text>
        {err && <Text style={{ color: colors.danger, fontSize: 12 }}>{err}</Text>}
      </View>
      <Ionicons name="open-outline" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

export const ls = StyleSheet.create({
  section: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 6 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13.5, color: colors.textMuted, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
});

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: colors.primary },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
  panel: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 },
  warn: { backgroundColor: colors.accentTint, borderColor: '#F2D3B6' },
  hero: { backgroundColor: colors.hero, borderColor: colors.hero },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#E8EBE7', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  mat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 52 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  matIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  matTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  matSub: { fontSize: 12.5, color: colors.textMuted },
  joinBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: colors.primaryTint },
  joinText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  joinCard: { backgroundColor: colors.primaryTint, borderRadius: 18, padding: 14, gap: 8 },
  joinInput: { flex: 1, minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.card, textAlign: 'center', fontSize: 22, fontWeight: '800', letterSpacing: 4, color: colors.text, fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }) },
  joinGo: { minWidth: 76, minHeight: 52, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  joinGoText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
});

/** "+ Join a class": a quick class-code box for learners. */
export function JoinClassCard({ startOpen }: { startOpen?: boolean }) {
  const { refresh } = useLearner();
  const { refreshFamily } = useAuth();
  const [open, setOpen] = useState(!!startOpen);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function join() {
    if (!code.trim()) return setErr('Enter the class code from your teacher.');
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await redeemCode(code, 'learner');
      setCode('');
      setMsg(`You've joined ${r.name}.`);
      await Promise.all([refresh(), refreshFamily()]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={s.joinBtn}>
        <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
        <Text style={s.joinText}>Join a class with a code</Text>
      </Pressable>
    );
  }
  return (
    <View style={s.joinCard}>
      <Text style={s.matTitle}>Join a class</Text>
      <Text style={s.matSub}>Enter the 6-character class code from your teacher.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus={!startOpen}
          placeholder="K7QM4P"
          placeholderTextColor="#B7BFB9"
          returnKeyType="go"
          onSubmitEditing={join}
          accessibilityLabel="Class code"
          style={s.joinInput}
        />
        <Pressable accessibilityRole="button" onPress={join} disabled={busy} style={s.joinGo}>
          {busy ? <ActivityIndicator color="#FFF" /> : <Text style={s.joinGoText}>Join</Text>}
        </Pressable>
      </View>
      {err && <Text style={{ color: colors.danger, fontSize: 13 }}>{err}</Text>}
      {msg && <Text style={{ color: colors.primaryDark, fontSize: 14, fontWeight: '700' }}>{'✓'} {msg}</Text>}
    </View>
  );
}
