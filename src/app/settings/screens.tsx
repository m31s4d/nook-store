import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button, colors, Field, FormModal, ListRow, showError } from '@/components/ui';
import { createScreen, deleteScreen, duplicateScreen, listScreens, renameScreen, type Screen } from '@/db/catalogRepo';
import { getDb } from '@/db/client';
import { useDbQuery } from '@/hooks/useDbQuery';
import { isCartEmpty, selectCart, useCartStore } from '@/store/useCartStore';

export { ErrorBoundary } from '@/components/ErrorBoundary';

type Action = 'create' | 'rename' | 'duplicate';
const TITLES: Record<Action, string> = {
  create: 'Screen anlegen', rename: 'Screen umbenennen', duplicate: 'Screen duplizieren',
};

export default function ScreensScreen() {
  const { data: screens, reload } = useDbQuery(listScreens, []);
  const [form, setForm] = useState<{ action: Action; id: string; name: string } | null>(null);

  const save = () => {
    if (!form) return;
    try {
      const db = getDb();
      if (form.action === 'create') createScreen(db, form.name);
      if (form.action === 'rename') renameScreen(db, form.id, form.name);
      if (form.action === 'duplicate') duplicateScreen(db, form.id, form.name);
      setForm(null);
      reload();
    } catch (error) {
      showError(error);
    }
  };

  const confirmDelete = (screen: Screen) => {
    const store = useCartStore.getState();
    const open = !isCartEmpty(selectCart(screen.id)(store));
    Alert.alert(
      `„${screen.name}“ löschen?`,
      `${open ? 'Der offene Warenkorb dieses Screens geht verloren. ' : ''}Abgeschlossene Belege bleiben erhalten.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () => {
            try {
              deleteScreen(getDb(), screen.id);
              store.clearCart(screen.id);
              reload();
            } catch (error) {
              showError(error);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Button label="Screen anlegen" variant="primary" onPress={() => setForm({ action: 'create', id: '', name: '' })} />
      {screens.map((s) => (
        <View key={s.id} style={styles.card}>
          <ListRow
            title={s.name}
            detail="Kacheln bearbeiten"
            value="›"
            onPress={() => router.push({ pathname: '/settings/screen/[id]', params: { id: s.id } })}
          />
          <View style={styles.actions}>
            <Button label="Umbenennen" onPress={() => setForm({ action: 'rename', id: s.id, name: s.name })} />
            <Button label="Duplizieren" onPress={() => setForm({ action: 'duplicate', id: s.id, name: `${s.name} Kopie` })} />
            <Button label="Löschen" onPress={() => confirmDelete(s)} />
          </View>
        </View>
      ))}

      <FormModal
        title={form ? TITLES[form.action] : ''}
        visible={form !== null}
        submitLabel="Speichern"
        canSubmit={!!form?.name.trim()}
        onClose={() => setForm(null)}
        onSubmit={save}
      >
        {form ? (
          <Field label="Name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="z. B. Markt 3" autoFocus />
        ) : null}
      </FormModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  card: { marginTop: 12, paddingHorizontal: 12, paddingBottom: 12, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
});
