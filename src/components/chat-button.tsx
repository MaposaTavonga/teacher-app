import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/constants/colors';
import { unreadTotal } from '@/lib/chat';

/** Chat icon for the top corner of the main screens, with an unread count. */
export function ChatButton({ light }: { light?: boolean }) {
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const check = () =>
        unreadTotal()
          .then((n) => alive && setUnread(n))
          .catch(() => undefined); // chat not set up yet (013 not run): just hide the badge
      check();
      const t = setInterval(check, 30000);
      return () => {
        alive = false;
        clearInterval(t);
      };
    }, [])
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Chats, ${unread} unread` : 'Chats'}
      onPress={() => router.push('/chat')}
      style={[s.btn, light && s.light]}>
      <Ionicons name="chatbubbles-outline" size={21} color={colors.text} />
      {unread > 0 && <Text style={s.badge}>{unread > 99 ? '99+' : unread}</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  light: { backgroundColor: '#FFFFFF' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.accent,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 20,
    overflow: 'hidden',
  },
});
