import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { colors } from '@/constants/colors';
import { LearnerProvider } from '@/lib/learner-context';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName) {
  return ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
}

// Learner side: their own progress only.
export default function LearnerLayout() {
  return (
    <LearnerProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textMuted }}>
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline') }} />
        <Tabs.Screen name="marks" options={{ title: 'My marks', tabBarIcon: tabIcon('stats-chart-outline') }} />
        <Tabs.Screen name="work" options={{ title: 'Work on', tabBarIcon: tabIcon('flag-outline') }} />
        <Tabs.Screen name="material" options={{ title: 'Material', tabBarIcon: tabIcon('library-outline') }} />
        <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: tabIcon('person-circle-outline') }} />
      </Tabs>
    </LearnerProvider>
  );
}
