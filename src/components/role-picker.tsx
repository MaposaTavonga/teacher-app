import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';
import type { JoinRole } from '@/lib/family';

export const ROLES: { role: JoinRole; title: string; sub: string; code: string; icon: ComponentProps<typeof Ionicons>['name']; tint: string; fg: string }[] = [
  { role: 'learner', title: "I'm a learner", sub: 'See my marks, what to work on and study material', code: 'the class code from your teacher', icon: 'school-outline', tint: colors.primaryTint, fg: colors.primary },
  { role: 'parent', title: "I'm a parent or guardian", sub: "Follow my child's progress and talk to teachers", code: "your child's parent code", icon: 'heart-outline', tint: colors.accentTint, fg: colors.accent },
  { role: 'teacher', title: "I'm a teacher", sub: 'Register, assessments, insights and reports', code: "your school's invite code", icon: 'easel-outline', tint: colors.purpleTint, fg: colors.purple },
];

export const roleInfo = (r: JoinRole | null | undefined) => ROLES.find((x) => x.role === r) ?? null;

export function RolePicker({ onPick, selected }: { onPick: (r: JoinRole) => void; selected?: JoinRole | null }) {
  return (
    <View style={{ gap: 10 }}>
      {ROLES.map((r) => (
        <Pressable
          key={r.role}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === r.role }}
          onPress={() => onPick(r.role)}
          style={[s.tile, selected === r.role && { borderColor: r.fg }]}>
          <View style={[s.icon, { backgroundColor: r.tint }]}>
            <Ionicons name={r.icon} size={24} color={r.fg} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.title}>{r.title}</Text>
            <Text style={s.sub}>{r.sub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  tile: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1.5, borderColor: colors.border, padding: 14, minHeight: 76 },
  icon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16.5, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
});
