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
  // A learner who chose "Skip for now" before joining a class still gets the learner screens.
  const meta = session?.user.user_metadata ?? {};
  const learnerNoClass = signedIn && !isFamily && meta.role === 'learner' && meta.skip_join === true;
  const isLearner = (isFamily && !!family?.learner) || learnerNoClass;

  // The app only decides which screens to SHOW.
  // The database's row-level security decides what data anyone can GET.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>

      {/* No role yet: one code box (school invite, class code or parent code). */}
      <Stack.Protected guard={signedIn && activeRole === null && !isFamily && !learnerNoClass}>
        <Stack.Screen name="pending" />
      </Stack.Protected>

      {/* Learners. */}
      <Stack.Protected guard={signedIn && activeRole === null && isLearner}>
        <Stack.Screen name="(learner)" />
      </Stack.Protected>

      {/* Parents. */}
      <Stack.Protected guard={signedIn && activeRole === null && isFamily && !isLearner}>
        <Stack.Screen name="(parent)" />
      </Stack.Protected>

      {/* Chat, for everyone with a role. */}
      <Stack.Protected guard={signedIn && (activeRole !== null || isFamily || learnerNoClass)}>
        <Stack.Screen name="chat" />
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
