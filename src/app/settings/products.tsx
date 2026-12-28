import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Choice, colors, EmptyText, Field, FormModal, ListRow, showError, TOUCH } from '@/components/ui';
import { listProducts, listTaxRates, saveProduct } from '@/db/catalogRepo';
import { getDb } from '@/db/client';
import { useDbQuery } from '@/hooks/useDbQuery';
import { centsToDecimalString, formatCents, parseCents } from '@/utils/money';
import { formatRate, type PriceType } from '@/utils/tax';

export { ErrorBoundary } from '@/components/ErrorBoundary';

const TILE_COLORS = [
  { hex: '#ef4444', name: 'Rot' },
  { hex: '#fb923c', name: 'Orange' },
  { hex: '#facc15', name: 'Gelb' },
  { hex: '#22c55e', name: 'Grün' },
  { hex: '#38bdf8', name: 'Blau' },
  { hex: '#a78bfa', name: 'Violett' },
];

interface FormState {
  id?: string;
  name: string;
  price: string;
  priceType: PriceType;
  taxRateId: string | null;
  category: string;
  color: string | null;
  sku: string;
  isArchived: boolean;
}

export default function ProductsScreen() {
  const [showArchived, setShowArchived] = useState(false);
  const { data, reload } = useDbQuery(
    (db) => ({ products: listProducts(db, { includeArchived: showArchived }), rates: listTaxRates(db) }),
    [showArchived],
  );
  const [form, setForm] = useState<FormState | null>(null);
  const priceCents = form ? parseCents(form.price) : null;

  // Deaktivierte Sätze sind nicht mehr wählbar, bleiben bei bestehenden Produkten aber sichtbar.
  const rateOptions = data.rates
    .filter((r) => r.isActive || r.id === form?.taxRateId)
    .map((r) => ({ value: r.id, label: `${r.name} ${formatRate(r.rateBps)}` }));

  const create = () =>
    setForm({
      name: '', price: '', priceType: 'GROSS', taxRateId: data.rates.find((r) => r.isActive)?.id ?? null,
      category: '', color: null, sku: '', isArchived: false,
    });

  const save = () => {
    if (!form || priceCents === null || !form.taxRateId) return;
    try {
      saveProduct(getDb(), { ...form, priceCents, taxRateId: form.taxRateId });
      setForm(null);
      reload();
    } catch (error) {
      showError(error);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.actions}>
        <Button label="Produkt anlegen" variant="primary" onPress={create} />
        <Button label="Archiv anzeigen" selected={showArchived} onPress={() => setShowArchived((v) => !v)} />
      </View>
      {data.products.length === 0 ? <EmptyText>Noch keine Produkte angelegt.</EmptyText> : null}
      {data.products.map((p) => (
        <ListRow
          key={p.id}
          title={p.name}
          detail={[
            p.priceType === 'GROSS' ? 'brutto' : 'netto', `MwSt. ${formatRate(p.rateBps)}`, p.category, p.sku,
            p.isArchived && 'Archiviert',
          ].filter(Boolean).join(', ')}
          value={formatCents(p.priceCents)}
          dimmed={p.isArchived}
          onPress={() =>
            setForm({ ...p, price: centsToDecimalString(p.priceCents), category: p.category ?? '', sku: p.sku ?? '' })
          }
        />
      ))}

      <FormModal
        title={form?.id ? 'Produkt ändern' : 'Produkt anlegen'}
        visible={form !== null}
        submitLabel="Speichern"
        canSubmit={priceCents !== null && !!form?.name.trim() && !!form.taxRateId}
        onClose={() => setForm(null)}
        onSubmit={save}
      >
        {form ? (
          <>
            <Field label="Name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
            <Field label="Preis in Euro" value={form.price} onChangeText={(price) => setForm({ ...form, price })} keyboardType="decimal-pad" placeholder="0,00" />
            <Choice
              label="Preisart"
              options={[{ value: 'GROSS', label: 'Brutto' }, { value: 'NET', label: 'Netto' }]}
              value={form.priceType}
              onChange={(priceType) => setForm({ ...form, priceType })}
            />
            <Choice label="MwSt.-Satz" options={rateOptions} value={form.taxRateId} onChange={(taxRateId) => setForm({ ...form, taxRateId })} />
            <Text style={styles.label}>Kachelfarbe (optional)</Text>
            <View style={styles.swatches}>
              {TILE_COLORS.map((c) => (
                <Pressable
                  key={c.hex}
                  accessibilityRole="button"
                  accessibilityLabel={c.name}
                  accessibilityState={{ selected: form.color === c.hex }}
                  onPress={() => setForm({ ...form, color: form.color === c.hex ? null : c.hex })}
                  style={[styles.swatch, { backgroundColor: c.hex }, form.color === c.hex && styles.swatchSelected]}
                />
              ))}
            </View>
            <Field label="Kategorie (optional)" value={form.category} onChangeText={(category) => setForm({ ...form, category })} />
            <Field label="SKU (optional)" value={form.sku} onChangeText={(sku) => setForm({ ...form, sku })} autoCapitalize="characters" />
            <Choice
              label="Status"
              options={[{ value: 'active', label: 'Aktiv' }, { value: 'archived', label: 'Archiviert' }]}
              value={form.isArchived ? 'archived' : 'active'}
              onChange={(value) => setForm({ ...form, isArchived: value === 'archived' })}
            />
          </>
        ) : null}
      </FormModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  label: { color: colors.text2, fontSize: 14, marginBottom: 6 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  swatch: { width: TOUCH - 4, height: TOUCH - 4, borderWidth: 3, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.text },
});
