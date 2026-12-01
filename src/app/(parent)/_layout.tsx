import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { colors } from '@/constants/colors';
import { LearnerProvider } from '@/lib/learner-context';
import { ParentProvider, useParent } from '@/lib/parent-context';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName) {
  return ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
}

function ParentTabs() {
  const { childId } = useParent();
  // Remount the child's data when the parent switches child.
  return (
    <LearnerProvider key={childId ?? 'none'} learnerId={childId ?? undefined}>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textMuted }}>
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline') }} />
        <Tabs.Screen name="marks" options={{ title: 'Marks', tabBarIcon: tabIcon('stats-chart-outline') }} />
        <Tabs.Screen name="attendance" options={{ title: 'Attendance', tabBarIcon: tabIcon('calendar-outline') }} />
        <Tabs.Screen name="material" options={{ title: 'Material', tabBarIcon: tabIcon('library-outline') }} />
        <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: tabIcon('person-circle-outline') }} />
      </Tabs>
    </LearnerProvider>
  );
}

// Parent side: everything about their own children, read-only.
export default function ParentLayout() {
  return (
    <ParentProvider>
      <ParentTabs />
    </ParentProvider>
  );
}
