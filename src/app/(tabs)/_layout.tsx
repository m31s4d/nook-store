import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';

import { colors } from '@/components/ui';

export { ErrorBoundary } from '@/components/ErrorBoundary';

const tabIcon = (name: ComponentProps<typeof Ionicons>['name']) =>
  function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Ionicons name={name} color={focused ? colors.text : colors.text2} size={size} />;
  };

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.text, tabBarInactiveTintColor: colors.text2 }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Kasse', tabBarIcon: tabIcon('cart-outline') }}
      />
      <Tabs.Screen
        name="report"
        options={{ title: 'Abschluss', tabBarIcon: tabIcon('receipt-outline') }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Einstellungen', tabBarIcon: tabIcon('settings-outline') }}
      />
    </Tabs>
  );
}
