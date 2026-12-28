import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, colors, EmptyText, SectionTitle, showError, ValueRow } from '@/components/ui';
import { getDb } from '@/db/client';
import { getOrder, PAYMENT_LABELS } from '@/db/orderRepo';
import { getBusinessInfo } from '@/db/settingsRepo';
import { useDbQuery } from '@/hooks/useDbQuery';
import { shareReceiptPdf } from '@/services/pdfExport';
import { formatDateKey, formatTime } from '@/utils/date';
import { formatCents } from '@/utils/money';
import { formatRate } from '@/utils/tax';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: order } = useDbQuery((db) => getOrder(db, id), [id]);
  const [exporting, setExporting] = useState(false);

  if (!order) return <View style={styles.content}><EmptyText>Dieser Beleg wurde nicht gefunden.</EmptyText></View>;

  const share = async () => {
    setExporting(true);
    try {
      await shareReceiptPdf(order, getBusinessInfo(getDb()));
    } catch (error) {
      showError(error);
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Rechnung {order.receiptNumber}</Text>
      <Text style={styles.meta}>
        {formatDateKey(order.businessDate)}, {formatTime(order.completedAt)} Uhr, {order.screenName}
      </Text>

      {order.items.map((item) => (
        <ValueRow
          key={item.position}
          label={`${item.quantity} × ${item.productName}`}
          detail={`Einzeln ${formatCents(item.unitPriceCents)}${item.priceType === 'NET' ? ' netto' : ''}, MwSt. ${formatRate(item.rateBps)}`}
          value={formatCents(item.grossCents)}
        />
      ))}
      {order.donationCents > 0 ? (
        <ValueRow label="Spende/Zuwendung" detail="ohne Mehrwertsteuer" value={formatCents(order.donationCents)} />
      ) : null}
      <ValueRow label={`Gesamt (${PAYMENT_LABELS[order.paymentMethod]})`} value={formatCents(order.totalCents)} strong />

      {order.taxes.length ? <SectionTitle>Enthaltene Mehrwertsteuer</SectionTitle> : null}
      {order.taxes.map((tax) => (
        <ValueRow
          key={tax.rateBps}
          label={formatRate(tax.rateBps)}
          detail={`Netto ${formatCents(tax.netCents)}`}
          value={formatCents(tax.taxCents)}
        />
      ))}

      <View style={styles.actions}>
        <Button label="Fertig" variant="primary" onPress={() => router.back()} />
        <Button label="Rechnung als PDF teilen" disabled={exporting} onPress={() => void share()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  meta: { color: colors.text2, fontSize: 15, marginTop: 4, marginBottom: 12 },
  actions: { gap: 8, marginTop: 24 },
});
