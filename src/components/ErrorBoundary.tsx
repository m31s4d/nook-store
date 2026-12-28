import type { ErrorBoundaryProps } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button, colors } from './ui';

/** Fängt Render- und Datenbankfehler ab. Expo Router nutzt den Export "ErrorBoundary" jeder Route. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>Diese Ansicht konnte nicht geladen werden</Text>
      <Text style={styles.message}>{error.message}</Text>
      <Button label="Erneut versuchen" onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  message: { color: colors.text2, fontSize: 16, lineHeight: 23 },
});
