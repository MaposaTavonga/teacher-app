import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RolePicker } from '@/components/role-picker';
import { Muted, Screen, Title } from '@/components/ui';
import { colors } from '@/constants/colors';

export default function Welcome() {
  return (
    <Screen>
      <View style={{ gap: 8, marginTop: 24 }}>
        <Title>[App name]</Title>
        <Muted>One app for teachers, learners and parents at your school.</Muted>
      </View>
      <Text style={styles.ask}>Who are you?</Text>
      <RolePicker onPick={(role) => router.push({ pathname: '/sign-up', params: { role } })} />
      <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} style={styles.login}>
        <Text style={styles.loginText}>
          Already have an account? <Text style={{ color: colors.primary, fontWeight: '800' }}>Log in</Text>
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ask: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 16 },
  login: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  loginText: { fontSize: 15, color: colors.textMuted },
});
