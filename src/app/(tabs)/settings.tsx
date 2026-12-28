import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, ListRow } from '@/components/ui';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function SettingsScreen() {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>Einstellungen</Text>
        <ListRow title="Produkte" detail="Preise, Steuersatz, Archiv" onPress={() => router.push('/settings/products')} />
        <ListRow title="Screens" detail="Märkte und ihre Kacheln" onPress={() => router.push('/settings/screens')} />
        <ListRow title="MwSt.-Sätze" detail="Anlegen, ändern, deaktivieren" onPress={() => router.push('/settings/tax-rates')} />
        <ListRow title="Belegangaben" detail="Name, Adresse und Fußzeile der PDFs" onPress={() => router.push('/settings/business')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', marginBottom: 12 },
});
