import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';

/** "‹ Studio" back link with an optional status on the right, then kicker + title + subtitle. */
export function StudioTop({ back = 'Studio', right, kicker, title, subtitle }: { back?: string; right?: ReactNode; kicker: string; title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={s.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${back}`} onPress={() => router.back()} style={s.back}>
          <Ionicons name="chevron-back" size={18} color={colors.primary} />
          <Text style={s.backText}>{back}</Text>
        </Pressable>
        {right}
      </View>
      <Text style={s.kicker}>{kicker}</Text>
      <Text style={s.title}>{title}</Text>
      {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingRight: 12 },
  backText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: colors.primary, marginTop: 6 },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
});
