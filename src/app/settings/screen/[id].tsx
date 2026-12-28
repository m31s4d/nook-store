import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, colors, EmptyText, ListRow, SectionTitle, showError } from '@/components/ui';
import { listProducts, listScreenProducts, listScreens, setScreenProducts } from '@/db/catalogRepo';
import { getDb } from '@/db/client';
import { useDbQuery } from '@/hooks/useDbQuery';
import { formatCents } from '@/utils/money';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function ScreenTilesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, reload } = useDbQuery(
    (db) => ({
      name: listScreens(db).find((s) => s.id === id)?.name ?? 'Kacheln',
      assigned: listScreenProducts(db, id),
      products: listProducts(db, { includeArchived: false }),
    }),
    [id],
  );
  const ids = data.assigned.map((p) => p.id);
  const available = data.products.filter((p) => !ids.includes(p.id));

  const save = (next: string[]) => {
    try {
      const db = getDb();
      db.withTransactionSync(() => setScreenProducts(db, id, next));
      reload();
    } catch (error) {
      showError(error);
    }
  };

  const move = (index: number, offset: number) => {
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    next.splice(index + offset, 0, moved!);
    save(next);
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: data.name }} />
      <SectionTitle>Auf diesem Screen</SectionTitle>
      {ids.length === 0 ? <EmptyText>Tippe unten auf ein Produkt, um es zuzuordnen.</EmptyText> : null}
      {data.assigned.map((p, index) => (
        <View key={p.id} style={styles.row}>
          <Text style={styles.name}>{p.name}</Text>
          <Button label="↑" accessibilityLabel={`${p.name} nach vorn`} disabled={index === 0} onPress={() => move(index, -1)} />
          <Button label="↓" accessibilityLabel={`${p.name} nach hinten`} disabled={index === ids.length - 1} onPress={() => move(index, 1)} />
          <Button label="✕" accessibilityLabel={`${p.name} vom Screen nehmen`} onPress={() => save(ids.filter((x) => x !== p.id))} />
        </View>
      ))}

      <SectionTitle>Weitere Produkte</SectionTitle>
      {available.length === 0 ? <EmptyText>Alle Produkte sind zugeordnet.</EmptyText> : null}
      {available.map((p) => (
        <ListRow key={p.id} title={`+ ${p.name}`} value={formatCents(p.priceCents)} onPress={() => save([...ids, p.id])} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingTop: 0, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6,
    borderBottomWidth: 1, borderBottomColor: colors.line,
  },
  name: { flex: 1, color: colors.text, fontSize: 16 },
});
