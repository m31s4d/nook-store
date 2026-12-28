import { listOrderItems, listOrders, PAYMENT_LABELS, type OrderFilter, type OrderHeader, type OrderItem } from '@/db/orderRepo';
import type { DailyReport } from '@/db/reportRepo';
import type { Db } from '@/db/schema';
import { formatDateKey, formatTime } from '@/utils/date';
import { centsToDecimalString } from '@/utils/money';
import { rateToDecimalString } from '@/utils/tax';

import { exportFile, fileNamePart, shareFile } from './shareFile';

const BOM = '\uFEFF';
const SEPARATOR = ';';
const LINE_END = '\r\n';

const HEADER = [
  'type', 'beleg_nr', 'datum', 'uhrzeit', 'screen', 'zahlungsart', 'position', 'bezeichnung', 'sku',
  'menge', 'einzelpreis', 'preisart', 'mwst_satz', 'netto', 'mwst', 'brutto',
];

/** Setzt Anführungszeichen, wenn nötig, und verdoppelt enthaltene. */
export function escapeCsv(value: string): string {
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Freitext, der wie eine Formel beginnt, bekommt ein Hochkomma, damit Excel ihn nicht ausführt. */
export function csvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Eine Zeile je verkaufter Position (type=SALE) und je Spende (type=DONATION). */
export function buildDailyCsv(orders: readonly OrderHeader[], items: readonly OrderItem[]): string {
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId);
    if (list) list.push(item);
    else itemsByOrder.set(item.orderId, [item]);
  }

  const rows: string[][] = [HEADER];
  for (const order of orders) {
    const shared = [
      order.receiptNumber,
      formatDateKey(order.businessDate),
      formatTime(order.completedAt),
      csvText(order.screenName),
      PAYMENT_LABELS[order.paymentMethod],
    ];
    for (const item of itemsByOrder.get(order.id) ?? []) {
      rows.push([
        'SALE', ...shared, String(item.position), csvText(item.productName), csvText(item.sku ?? ''),
        String(item.quantity), centsToDecimalString(item.unitPriceCents),
        item.priceType === 'GROSS' ? 'Brutto' : 'Netto', rateToDecimalString(item.rateBps),
        centsToDecimalString(item.netCents), centsToDecimalString(item.taxCents), centsToDecimalString(item.grossCents),
      ]);
    }
    if (order.donationCents > 0) {
      // Spenden sind kein Umsatz: Betrag in der Brutto-Spalte, Steuerspalten bleiben leer.
      rows.push([
        'DONATION', ...shared, '', 'Spende/Zuwendung', '', '1', centsToDecimalString(order.donationCents),
        '', '', '', '', centsToDecimalString(order.donationCents),
      ]);
    }
  }
  return BOM + rows.map((row) => row.map(escapeCsv).join(SEPARATOR) + LINE_END).join('');
}

export function dailyFileName(report: DailyReport, extension: 'csv' | 'pdf'): string {
  const scope = report.filter.screenId ? fileNamePart(report.screenLabel) : 'Alle';
  return `Tagesabschluss_${report.filter.date}_${scope}.${extension}`;
}

export async function shareDailyCsv(db: Db, report: DailyReport): Promise<void> {
  const filter: OrderFilter = report.filter;
  const file = exportFile(dailyFileName(report, 'csv'));
  file.create({ overwrite: true });
  await file.write(buildDailyCsv(listOrders(db, filter), listOrderItems(db, filter)));
  await shareFile(file, 'csv', 'Tagesdaten als CSV teilen');
}
