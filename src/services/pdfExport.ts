import { File } from 'expo-file-system';
import * as Print from 'expo-print';

import {
  groupItemsByOrder, listOrderItems, listOrders, PAYMENT_LABELS, type OrderDetails, type OrderHeader, type OrderItem,
} from '@/db/orderRepo';
import type { DailyReport } from '@/db/reportRepo';
import type { Db } from '@/db/schema';
import type { BusinessInfo } from '@/db/settingsRepo';
import { formatDateKey, formatHourMinute, formatTime } from '@/utils/date';
import { formatCents } from '@/utils/money';
import { formatRate, type TaxSummary } from '@/utils/tax';

import { dailyFileName } from './csvExport';
import { exportFile, shareFile } from './shareFile';

// Seitengrößen in Punkt (72 dpi)
const A4 = { width: 595, height: 842 };
const A5 = { width: 420, height: 595 };
const MARGIN = 36;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ---------- HTML-Bausteine ---------- */

type Column = { label: string; numeric?: boolean };

/** Zellen werden hier zentral maskiert, Aufrufer übergeben Rohtext. */
function table(columns: Column[], rows: string[][], footer?: string[]): string {
  const cell = (tag: 'th' | 'td', text: string, index: number) =>
    `<${tag}${columns[index]?.numeric ? ' class="num"' : ''}>${escapeHtml(text)}</${tag}>`;
  const row = (tag: 'th' | 'td', cells: string[]) => `<tr>${cells.map((c, i) => cell(tag, c, i)).join('')}</tr>`;
  return `<table>
    <thead>${row('th', columns.map((c) => c.label))}</thead>
    <tbody>${rows.map((r) => row('td', r)).join('')}</tbody>
    ${footer ? `<tbody class="sum">${row('td', footer)}</tbody>` : ''}
  </table>`;
}

function taxTable(taxes: readonly TaxSummary[], totals: Omit<TaxSummary, 'rateBps'>): string {
  return table(
    [
      { label: 'MwSt.-Satz' },
      { label: 'Netto', numeric: true },
      { label: 'MwSt.', numeric: true },
      { label: 'Brutto', numeric: true },
    ],
    taxes.map((t) => [formatRate(t.rateBps), formatCents(t.netCents), formatCents(t.taxCents), formatCents(t.grossCents)]),
    ['Summe', formatCents(totals.netCents), formatCents(totals.taxCents), formatCents(totals.grossCents)],
  );
}

function businessHeader(business: BusinessInfo): string {
  const lines = [business.address, business.taxNumber && `Steuernummer/USt-IdNr.: ${business.taxNumber}`]
    .filter(Boolean)
    .map((line) => escapeHtml(line).replace(/\n/g, '<br>'))
    .join('<br>');
  return `<header><strong>${escapeHtml(business.name)}</strong>${lines ? `<p>${lines}</p>` : ''}</header>`;
}

function page(title: string, body: string, business: BusinessInfo): string {
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { margin: ${MARGIN}px; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 11px/1.45 -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #111; }
  header { margin-bottom: 20px; }
  header strong { font-size: 14px; }
  header p { margin: 2px 0 0; color: #555; }
  h1 { font-size: 20px; line-height: 1.2; margin: 0 0 4px; }
  h2 { font-size: 12px; margin: 20px 0 4px; break-after: avoid; }
  h3 { font-size: 11px; margin: 0 0 2px; break-after: avoid; }
  .receipt { margin-top: 14px; break-inside: avoid; }
  /* Feste Breiten, damit die Spalten aller Belege untereinander stehen. */
  .receipt table { table-layout: fixed; }
  .receipt th:nth-child(1) { width: 11%; }
  .receipt th:nth-child(3) { width: 20%; }
  .receipt th:nth-child(4) { width: 17%; }
  .receipt td { overflow-wrap: anywhere; }
  .meta { color: #555; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { text-align: left; padding: 5px 8px 5px 0; border-bottom: 1px solid #ddd; vertical-align: top; }
  th:last-child, td:last-child { padding-right: 0; }
  th { font-weight: 600; color: #555; border-bottom-color: #111; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sum td { font-weight: 700; border-top: 1px solid #111; border-bottom: 0; }
  .total td { font-size: 15px; font-weight: 700; border-bottom: 0; padding-top: 10px; }
  .note { color: #555; margin: 6px 0 0; }
  footer { margin-top: 28px; color: #555; }
</style></head>
<body>${businessHeader(business)}${body}
${business.footer ? `<footer>${escapeHtml(business.footer).replace(/\n/g, '<br>')}</footer>` : ''}
</body></html>`;
}

const totalRow = (label: string, cents: number) =>
  `<table class="total"><tr><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(formatCents(cents))}</td></tr></table>`;

const unitPrice = (item: OrderItem) => formatCents(item.unitPriceCents) + (item.priceType === 'NET' ? ' netto' : '');

function transactionBlock(order: OrderHeader, items: readonly OrderItem[]): string {
  const heading = [
    order.receiptNumber, `${formatHourMinute(order.completedAt)} Uhr`, order.screenName, PAYMENT_LABELS[order.paymentMethod],
  ].join(' · ');
  const rows = items.map((i) => [String(i.quantity), i.productName, unitPrice(i), formatCents(i.grossCents)]);
  if (order.donationCents > 0) rows.push(['', 'Spende/Zuwendung', '', formatCents(order.donationCents)]);
  return `<section class="receipt"><h3>${escapeHtml(heading)}</h3>
    ${table(
      [{ label: 'Menge' }, { label: 'Produkt' }, { label: 'Einzelpreis', numeric: true }, { label: 'Brutto', numeric: true }],
      rows,
      ['Summe', '', '', formatCents(order.totalCents)],
    )}</section>`;
}

/* ---------- Dokumente ---------- */

export function buildReceiptHtml(order: OrderDetails, business: BusinessInfo): string {
  const items = order.items.length
    ? table(
        [
          { label: 'Menge', numeric: false },
          { label: 'Artikel' },
          { label: 'Einzelpreis', numeric: true },
          { label: 'MwSt.', numeric: true },
          { label: 'Brutto', numeric: true },
        ],
        order.items.map((i) => [
          String(i.quantity),
          i.productName,
          unitPrice(i),
          formatRate(i.rateBps),
          formatCents(i.grossCents),
        ]),
      ) + `<h2>Enthaltene Mehrwertsteuer</h2>${taxTable(order.taxes, order)}`
    : '';

  const donation = order.donationCents
    ? `<h2>Spende/Zuwendung</h2>
       ${table(
         [{ label: 'Freiwilliger Betrag, ohne Mehrwertsteuer' }, { label: 'Betrag', numeric: true }],
         [['Spende/Zuwendung', formatCents(order.donationCents)]],
       )}
       <p class="note">Dieser Beleg ist keine Zuwendungsbestätigung (Spendenquittung).</p>`
    : '';

  return page(
    `Rechnung ${order.receiptNumber}`,
    `<h1>Rechnung ${escapeHtml(order.receiptNumber)}</h1>
     <p class="meta">${formatDateKey(order.businessDate)}, ${formatTime(order.completedAt)} Uhr · ${escapeHtml(order.screenName)}</p>
     ${items}${donation}
     ${totalRow(`Gesamt (${PAYMENT_LABELS[order.paymentMethod]})`, order.totalCents)}`,
    business,
  );
}

export function buildDailyReportHtml(
  report: DailyReport,
  business: BusinessInfo,
  orders: readonly OrderHeader[],
  items: readonly OrderItem[],
): string {
  const itemsByOrder = groupItemsByOrder(items);
  const title = `Tagesabschluss ${formatDateKey(report.filter.date)}`;
  return page(
    title,
    `<h1>${escapeHtml(title)}</h1>
     <p class="meta">${escapeHtml(report.screenLabel)}</p>
     ${table(
       [{ label: 'Kennzahl' }, { label: 'Wert', numeric: true }],
       [
         ['Kunden (abgeschlossene Bestellungen)', String(report.customerCount)],
         ['Verkaufte Produkte', String(report.itemCount)],
         ['Umsatz netto', formatCents(report.netCents)],
         ['Umsatz brutto', formatCents(report.grossCents)],
         [`Spenden/Zuwendungen (${report.donationCount})`, formatCents(report.donationCents)],
       ],
       ['Einnahmen gesamt', formatCents(report.totalCents)],
     )}
     <h2>Zahlungsarten</h2>
     ${table(
       [
         { label: 'Zahlungsart' },
         { label: 'Belege', numeric: true },
         { label: 'Umsatz brutto', numeric: true },
         { label: 'Spenden', numeric: true },
         { label: 'Gesamt', numeric: true },
       ],
       report.payments.map((p) => [
         PAYMENT_LABELS[p.method], String(p.orderCount),
         formatCents(p.salesCents), formatCents(p.donationCents), formatCents(p.totalCents),
       ]),
     )}
     <h2>Umsatz nach MwSt.-Satz (ohne Spenden)</h2>
     ${taxTable(report.taxes, report)}
     <h2>Verkaufte Produkte</h2>
     ${table(
       [
         { label: 'Produkt' },
         { label: 'Menge', numeric: true },
         { label: 'Netto', numeric: true },
         { label: 'Brutto', numeric: true },
       ],
       report.products.map((p) => [p.name, String(p.quantity), formatCents(p.netCents), formatCents(p.grossCents)]),
       ['Summe', String(report.itemCount), formatCents(report.netCents), formatCents(report.grossCents)],
     )}
     <h2>Transaktionen</h2>
     ${orders.map((order) => transactionBlock(order, itemsByOrder.get(order.id) ?? [])).join('')}`,
    business,
  );
}

/* ---------- Erzeugen und teilen ---------- */

async function sharePdf(html: string, size: typeof A4, fileName: string, dialogTitle: string): Promise<void> {
  // iOS nutzt `margins`, Android die @page-Regel im HTML.
  const { uri } = await Print.printToFileAsync({
    html,
    ...size,
    margins: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
  });
  // expo-print vergibt einen zufälligen Namen. Umbenennen, damit der Empfänger einen sinnvollen sieht.
  const target = exportFile(fileName);
  await new File(uri).move(target, { overwrite: true });
  await shareFile(exportFile(fileName), 'pdf', dialogTitle);
}

export const shareReceiptPdf = (order: OrderDetails, business: BusinessInfo) =>
  sharePdf(buildReceiptHtml(order, business), A5, `Rechnung_${order.receiptNumber}.pdf`, 'Rechnung teilen');

export const shareDailyPdf = (db: Db, report: DailyReport, business: BusinessInfo) =>
  sharePdf(
    buildDailyReportHtml(report, business, listOrders(db, report.filter), listOrderItems(db, report.filter)),
    A4,
    dailyFileName(report, 'pdf'),
    'Tagesbericht als PDF teilen',
  );
