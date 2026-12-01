import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';
import type { LevelInfo } from '@/lib/paper-rules';

const LEVEL_TONE: Record<number, { bg: string; fg: string }> = {
  1: { bg: colors.primaryTint, fg: colors.primaryDark },
  2: { bg: colors.accentTint, fg: colors.accent },
  3: { bg: colors.infoTint, fg: colors.info },
  4: { bg: colors.purpleTint, fg: colors.purple },
};

export function LevelBadge({ level, levels }: { level: number | null; levels: LevelInfo[] }) {
  if (!level) return <Text style={[s.badge, { backgroundColor: '#EEF0EC', color: colors.textMuted }]}>?</Text>;
  const t = LEVEL_TONE[level];
  return <Text style={[s.badge, { backgroundColor: t.bg, color: t.fg }]}>{levels.find((l) => l.level === level)?.short ?? level}</Text>;
}

/** One cognitive level: bar of its share of the paper, with a black tick at the CAPS target. */
export function LevelBar({ name, percent, target, marks, highlight }: { name: string; percent: number; target: number | null; marks: number; highlight?: boolean }) {
  return (
    <View style={s.row} accessibilityLabel={`${name}: ${percent}% of marks${target !== null ? `, target ${target}%` : ''}`}>
      <Text style={[s.name, highlight && { color: colors.accent, fontWeight: '700' }]} numberOfLines={1}>
        {name}
      </Text>
      <View style={s.track}>
        <View style={[s.fill, { width: `${Math.min(100, percent)}%`, backgroundColor: highlight ? colors.accent : colors.primary }]} />
        {target !== null && <View style={[s.tick, { left: `${Math.min(100, target)}%` }]} />}
      </View>
      <Text style={[s.value, highlight && { color: colors.accent, fontWeight: '700' }]}>
        {percent}%{target !== null ? ` · ${target}` : ` · ${marks}m`}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', textAlign: 'center', minWidth: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 26 },
  name: { width: 112, fontSize: 13.5, color: colors.text },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#E8EBE7', overflow: 'visible' },
  fill: { height: 8, borderRadius: 4 },
  tick: { position: 'absolute', top: -4, width: 2.5, height: 16, marginLeft: -1, backgroundColor: '#16201C', borderRadius: 1 },
  value: { width: 64, textAlign: 'right', fontSize: 12.5, color: colors.textMuted },
});
