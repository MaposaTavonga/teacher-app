import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/studio-ui';
import { colors } from '@/constants/colors';
import { useParent } from '@/lib/parent-context';

/** Chips to switch between children, plus who is still waiting for the teacher. */
export function ChildSwitcher() {
  const { kids, childId, setChildId } = useParent();
  if (!kids) return null;
  return (
    <View style={{ gap: 8 }}>
      {kids.children.length > 1 && (
        <View style={s.wrap}>
          {kids.children.map((c) => (
            <Chip key={c.id} label={c.firstName} selected={c.id === childId} onPress={() => setChildId(c.id)} />
          ))}
        </View>
      )}
      {kids.waiting.length > 0 && (
        <Text style={s.waiting}>
          Waiting for the teacher to confirm you as {kids.waiting.join(' and ')}'s parent. This is a once-off check to keep learners' marks private.
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waiting: { fontSize: 13.5, lineHeight: 19, color: colors.accent, backgroundColor: colors.accentTint, borderRadius: 14, padding: 12, overflow: 'hidden' },
});
