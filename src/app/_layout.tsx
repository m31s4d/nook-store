import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '@/components/ui';

export { ErrorBoundary } from '@/components/ErrorBoundary';

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent, background: colors.bg, card: colors.bg, text: colors.text, border: colors.line,
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerBackTitle: 'Zurück',
          headerTintColor: colors.text,
          // Ab iOS 26 ist der Header sonst transparent und verdeckt den Anfang der Seite.
          headerTransparent: false,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="receipt/[id]" options={{ title: 'Beleg' }} />
        <Stack.Screen name="settings/tax-rates" options={{ title: 'MwSt.-Sätze' }} />
        <Stack.Screen name="settings/products" options={{ title: 'Produkte' }} />
        <Stack.Screen name="settings/screens" options={{ title: 'Screens' }} />
        <Stack.Screen name="settings/screen/[id]" options={{ title: 'Kacheln' }} />
        <Stack.Screen name="settings/business" options={{ title: 'Belegangaben' }} />
      </Stack>
    </ThemeProvider>
  );
}
