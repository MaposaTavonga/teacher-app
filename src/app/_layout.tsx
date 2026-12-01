import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { hasFamilyRole } from '@/lib/family';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { loading, session, activeRole, family } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null; // splash screen stays up

  const signedIn = !!session;
  const isFamily = hasFamilyRole(family);

  // The app only decides which screens to SHOW.
  // The database's row-level security decides what data anyone can GET.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>

      {/* No role yet: one code box (school invite, class code or parent code). */}
      <Stack.Protected guard={signedIn && activeRole === null && !isFamily}>
        <Stack.Screen name="pending" />
      </Stack.Protected>

      {/* Learners and parents. */}
      <Stack.Protected guard={signedIn && activeRole === null && isFamily}>
        <Stack.Screen name="family" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && activeRole === 'teacher'}>
        <Stack.Screen name="(teacher)" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && (activeRole === 'admin' || activeRole === 'hod')}>
        <Stack.Screen name="(admin)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}
