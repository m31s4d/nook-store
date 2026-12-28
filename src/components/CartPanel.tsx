import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PAYMENT_LABELS, type PaymentMethod } from '@/db/orderRepo';
import { isCartEmpty, useCartStore, type Cart } from '@/store/useCartStore';
import { centsToDecimalString, formatCents, parseCents } from '@/utils/money';
import { calculateSale } from '@/utils/tax';

import { Button, colors, Field, FormModal, mono, TOUCH } from './ui';

const QUICK_DONATIONS = [100, 200, 500, 1000];

export function CartPanel(props: { screenId: string; cart: Cart; onCheckout: (method: PaymentMethod) => void }) {
  const { screenId, cart, onCheckout } = props;
  const { changeQuantity, removeLine, setDonation } = useCartStore.getState();
  const [donationInput, setDonationInput] = useState<string | null>(null);

  const sale = calculateSale(cart.lines);
  const empty = isCartEmpty(cart);
  const parsedDonation = donationInput === null ? null : parseCents(donationInput);

  const openDonation = () => setDonationInput(cart.donationCents ? centsToDecimalString(cart.donationCents) : '');

  return (
    <View style={styles.panel}>
      <ScrollView style={styles.lines} keyboardShouldPersistTaps="handled">
        {empty ? <Text style={styles.empty}>Tippe auf ein Produkt, um es hinzuzufügen.</Text> : null}

        {cart.lines.map((line, index) => (
          <View key={line.key} style={styles.line}>
            <View style={styles.lineText}>
              <Text style={styles.name} numberOfLines={1}>{line.name}</Text>
              <Text style={styles.amount}>{formatCents(sale.lines[index]!.grossCents)}</Text>
            </View>
            <Step label="−" hint={`${line.name}: eins weniger`} onPress={() => changeQuantity(screenId, line.key, -1)} />
            <Text style={styles.quantity}>{line.quantity}</Text>
            <Step label="+" hint={`${line.name}: eins mehr`} onPress={() => changeQuantity(screenId, line.key, 1)} />
            <Step label="✕" hint={`${line.name} entfernen`} onPress={() => removeLine(screenId, line.key)} />
          </View>
        ))}

        {cart.donationCents > 0 ? (
          <View style={styles.line}>
            <Pressable accessibilityRole="button" accessibilityHint="Betrag ändern" style={styles.lineText} onPress={openDonation}>
              <Text style={styles.name}>Spende/Zuwendung</Text>
              <Text style={styles.amount}>{formatCents(cart.donationCents)}</Text>
            </Pressable>
            <Step label="✕" hint="Spende entfernen" onPress={() => setDonation(screenId, 0)} />
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.totalRow}>
        <Button label={cart.donationCents ? 'Spende ändern' : 'Spende hinzufügen'} onPress={openDonation} />
        <Text accessibilityLabel={`Gesamt ${formatCents(sale.grossCents + cart.donationCents)}`} style={styles.total}>
          {formatCents(sale.grossCents + cart.donationCents)}
        </Text>
      </View>

      <View style={styles.pay}>
        {(['CASH', 'CARD'] as const).map((method) => (
          <Button
            key={method}
            label={PAYMENT_LABELS[method]}
            accessibilityLabel={`Mit Zahlungsart ${PAYMENT_LABELS[method]} abschließen`}
            variant="primary"
            disabled={empty}
            onPress={() => onCheckout(method)}
            style={styles.payButton}
          />
        ))}
      </View>

      <FormModal
        title="Spende/Zuwendung"
        visible={donationInput !== null}
        submitLabel="Übernehmen"
        canSubmit={parsedDonation !== null}
        onClose={() => setDonationInput(null)}
        onSubmit={() => {
          if (parsedDonation === null) return;
          setDonation(screenId, parsedDonation);
          setDonationInput(null);
        }}
      >
        <Field
          label="Betrag in Euro"
          value={donationInput ?? ''}
          onChangeText={setDonationInput}
          keyboardType="decimal-pad"
          placeholder="0,00"
          autoFocus
          selectTextOnFocus
        />
        <View style={styles.quick}>
          {QUICK_DONATIONS.map((cents) => (
            <Button
              key={cents}
              label={`${cents / 100} €`}
              onPress={() => setDonationInput(centsToDecimalString(cents))}
              style={styles.payButton}
            />
          ))}
        </View>
      </FormModal>
    </View>
  );
}

function Step({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}
    >
      <Text style={styles.stepText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, padding: 12, backgroundColor: colors.bg2 },
  lines: { flex: 1 },
  empty: { color: colors.text2, fontSize: 16, paddingVertical: 12 },
  line: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 4,
    borderBottomWidth: 1, borderBottomColor: colors.line,
  },
  lineText: { flex: 1, minHeight: TOUCH, justifyContent: 'center', paddingRight: 8 },
  name: { color: colors.text, fontSize: 16 },
  amount: { color: colors.text2, fontSize: 14, fontFamily: mono, marginTop: 1 },
  quantity: { minWidth: 32, textAlign: 'center', color: colors.text, fontSize: 17, fontFamily: mono },
  step: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  stepPressed: { backgroundColor: colors.line2 },
  stepText: { color: colors.text, fontSize: 22 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  total: { flexShrink: 1, color: colors.text, fontSize: 26, fontWeight: '700', fontFamily: mono },
  pay: { flexDirection: 'row', gap: 8 },
  payButton: { flex: 1 },
  quick: { flexDirection: 'row', gap: 8, marginBottom: 8 },
});
