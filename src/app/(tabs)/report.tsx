import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateSelector } from '@/components/DateSelector';
import { Button, colors, EmptyText, ListRow, mono, SectionTitle, showError, ValueRow } from '@/components/ui';
import { getDb } from '@/db/client';
import { listOrders, PAYMENT_LABELS } from '@/db/orderRepo';
import { getDailyReport, listReportScreens } from '@/db/reportRepo';
import { getBusinessInfo } from '@/db/settingsRepo';
import { useDbQuery } from '@/hooks/useDbQuery';
import { shareDailyCsv } from '@/services/csvExport';
import { shareDailyPdf } from '@/services/pdfExport';
import { formatTime, toDateKey } from '@/utils/date';
import { formatCents } from '@/utils/money';
import { formatRate } from '@/utils/tax';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function ReportScreen() {
  const [date, setDate] = useState(() => toDateKey(new Date()));
  const [screenId, setScreenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const { data } = useDbQuery(
    (db) => ({
      screens: listReportScreens(db, date),
      report: getDailyReport(db, { date, screenId }),
      orders: listOrders(db, { date, screenId }),
    }),
    [date, screenId],
  );
  const { report, orders, screens } = data;
  const empty = report.customerCount === 0;

  // Vor dem Export neu lesen, damit auch gerade abgeschlossene Belege enthalten sind.
  const runExport = async (type: 'pdf' | 'csv') => {
    setExporting(true);
    try {
      const db = getDb();
      const fresh = getDailyReport(db, { date, screenId });
      await (type === 'pdf' ? shareDailyPdf(db, fresh, getBusinessInfo(db)) : shareDailyCsv(db, fresh));
    } catch (error) {
      showError(error);
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>Tagesabschluss</Text>
        <DateSelector value={date} onChange={(next) => { setDate(next); setScreenId(null); }} />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <Button label="Alle Screens" selected={screenId === null} onPress={() => setScreenId(null)} />
          {screens.map((s) => (
            <Button key={s.id} label={s.name} selected={s.id === screenId} onPress={() => setScreenId(s.id)} />
          ))}
        </ScrollView>

        <View style={styles.stats}>
          <Stat label="Umsatz brutto" value={formatCents(report.grossCents)} />
          <Stat label="Umsatz netto" value={formatCents(report.netCents)} />
          <Stat label="Kunden" value={String(report.customerCount)} />
          <Stat label="Produkte" value={String(report.itemCount)} />
        </View>

        <ValueRow label="Umsatz brutto" value={formatCents(report.grossCents)} />
        <ValueRow label="Spenden/Zuwendungen" detail="kein Umsatz" value={formatCents(report.donationCents)} />
        <ValueRow label="Einnahmen gesamt" value={formatCents(report.totalCents)} strong />

        <View style={styles.exports}>
          <Button
            label="Tagesbericht als PDF teilen"
            variant="primary"
            disabled={empty || exporting}
            onPress={() => void runExport('pdf')}
          />
          <Button label="Tagesdaten als CSV teilen" disabled={empty || exporting} onPress={() => void runExport('csv')} />
        </View>

        {empty ? (
          <EmptyText>Für diese Auswahl gibt es keine Belege.</EmptyText>
        ) : (
          <>
            <SectionTitle>Zahlungsarten</SectionTitle>
            {report.payments.map((p) => (
              <ValueRow
                key={p.method}
                label={PAYMENT_LABELS[p.method]}
                detail={`${countLabel(p.orderCount, 'Beleg', 'Belege')}, davon Spenden ${formatCents(p.donationCents)}`}
                value={formatCents(p.totalCents)}
              />
            ))}

            <SectionTitle>Umsatz nach MwSt.-Satz</SectionTitle>
            {report.taxes.length === 0 ? <EmptyText>Nur Spenden, kein Umsatz.</EmptyText> : null}
            {report.taxes.map((t) => (
              <ValueRow
                key={t.rateBps}
                label={formatRate(t.rateBps)}
                detail={`Netto ${formatCents(t.netCents)}, MwSt. ${formatCents(t.taxCents)}`}
                value={formatCents(t.grossCents)}
              />
            ))}

            {report.products.length ? <SectionTitle>Verkaufte Produkte</SectionTitle> : null}
            {report.products.map((p) => (
              <ValueRow key={`${p.productId}:${p.name}`} label={`${p.quantity} × ${p.name}`} value={formatCents(p.grossCents)} />
            ))}

            <SectionTitle>Belege</SectionTitle>
            {orders.map((o) => (
              <ListRow
                key={o.id}
                title={o.receiptNumber}
                detail={`${formatTime(o.completedAt)}, ${o.screenName}, ${PAYMENT_LABELS[o.paymentMethod]}`}
                value={formatCents(o.totalCents)}
                onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: o.id } })}
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const countLabel = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', marginBottom: 12 },
  filters: { gap: 8, paddingVertical: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  stat: { flexGrow: 1, flexBasis: '45%', padding: 14, backgroundColor: colors.bg3, borderWidth: 1, borderColor: colors.line },
  statLabel: { color: colors.text2, fontSize: 14 },
  statValue: { color: colors.text, fontSize: 22, fontWeight: '700', fontFamily: mono, marginTop: 4 },
  exports: { gap: 8, marginTop: 16 },
});
