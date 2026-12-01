// Small building blocks shared by the Assessment Studio screens.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';

export function Chip({ label, selected, onPress, disabled }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[s.chip, selected && s.chipOn, disabled && { opacity: 0.4 }]}>
      <Text style={[s.chipText, selected && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.section}>{children}</Text>
      {right}
    </View>
  );
}

export function Stat({ value, label, tone = 'plain' }: { value: string; label: string; tone?: 'plain' | 'good' | 'warn' }) {
  const bg = tone === 'good' ? colors.primaryTint : tone === 'warn' ? colors.warningTint : colors.card;
  const fg = tone === 'good' ? colors.primaryDark : tone === 'warn' ? colors.warning : colors.text;
  return (
    <View style={[s.stat, { backgroundColor: bg, borderColor: tone === 'plain' ? colors.border : bg }]}>
      <Text style={[s.statValue, { color: fg }]}>{value}</Text>
      <Text style={[s.statLabel, { color: tone === 'plain' ? colors.textMuted : fg }]}>{label}</Text>
    </View>
  );
}

export function Pill({ text, tone }: { text: string; tone: 'good' | 'warn' | 'info' | 'plain' }) {
  const map = {
    good: [colors.primaryTint, colors.primaryDark],
    warn: [colors.warningTint, colors.warning],
    info: [colors.infoTint, colors.info],
    plain: ['#EEF0EC', colors.text],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

/** Horizontal bar with a label and value. Below `warnBelow` it turns orange. */
export function BarRow({ label, value, sub, warnBelow = 50 }: { label: string; value: number | null; sub?: string; warnBelow?: number }) {
  const warn = value !== null && value < warnBelow;
  return (
    <View style={{ gap: 4 }}>
      <View style={s.barHead}>
        <Text style={s.barLabel} numberOfLines={1}>
          {label}
          {sub ? <Text style={s.barSub}>{`  ${sub}`}</Text> : null}
        </Text>
        <Text style={[s.barValue, warn && { color: colors.warning }]}>{value === null ? '—' : `${value}%`}</Text>
      </View>
      <View style={s.track}>
        <View style={[s.fill, { width: `${Math.max(0, Math.min(100, value ?? 0))}%`, backgroundColor: warn ? '#C2620E' : colors.primary }]} />
      </View>
    </View>
  );
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? (100 * done) / total : 0;
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: `${pct}%`, backgroundColor: done >= total && total > 0 ? colors.primary : '#C2620E' }]} />
    </View>
  );
}

export function SmallButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[s.smallBtn, primary && s.smallBtnPrimary]}>
      <Text style={[s.smallBtnText, primary && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 10 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  section: { fontSize: 17, fontWeight: '700', color: colors.text },
  stat: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 12, gap: 2 },
  statValue: { fontSize: 22, fontWeight: '700' },
  statLabel: { fontSize: 12 },
  pill: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '700' },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  barLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  barSub: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  barValue: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  track: { height: 8, borderRadius: 4, backgroundColor: '#EEF0EC', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  smallBtn: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  smallBtnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  smallBtnText: { fontSize: 14, fontWeight: '600', color: colors.text },
});
