import type { TaxSummary } from '@/utils/tax';

import { listScreens, type Screen } from './catalogRepo';
import { FILTER_SQL, filterParams, type OrderFilter, type PaymentMethod } from './orderRepo';
import type { Db } from './schema';

export interface ProductSummary {
  productId: string;
  name: string;
  quantity: number;
  netCents: number;
  grossCents: number;
}

export interface PaymentSummary {
  method: PaymentMethod;
  orderCount: number;
  salesCents: number;
  donationCents: number;
  totalCents: number;
}

export interface DailyReport {
  filter: OrderFilter;
  screenLabel: string;
  customerCount: number;
  itemCount: number;
  netCents: number;
  taxCents: number;
  grossCents: number;
  donationCents: number;
  donationCount: number;
  totalCents: number;
  products: ProductSummary[];
  taxes: TaxSummary[];
  payments: PaymentSummary[];
}

/** Summiert ausschließlich gespeicherte Belegwerte. Hier wird nichts neu gerundet. */
export function getDailyReport(db: Db, filter: OrderFilter): DailyReport {
  const params = filterParams(filter);

  const totals = db.getFirstSync<
    Pick<DailyReport, 'customerCount' | 'netCents' | 'taxCents' | 'grossCents' | 'totalCents'>
  >(
    `SELECT COUNT(*) AS customerCount, COALESCE(SUM(net_cents), 0) AS netCents,
       COALESCE(SUM(tax_cents), 0) AS taxCents, COALESCE(SUM(gross_cents), 0) AS grossCents,
       COALESCE(SUM(total_cents), 0) AS totalCents
     FROM orders o WHERE ${FILTER_SQL}`,
    params,
  )!;

  const donations = db.getFirstSync<Pick<DailyReport, 'donationCents' | 'donationCount'>>(
    `SELECT COUNT(*) AS donationCount, COALESCE(SUM(d.amount_cents), 0) AS donationCents
     FROM donations d JOIN orders o ON o.id = d.order_id WHERE ${FILTER_SQL}`,
    params,
  )!;

  const products = db.getAllSync<ProductSummary>(
    `SELECT i.product_id AS productId, i.product_name AS name, SUM(i.quantity) AS quantity,
       SUM(i.net_cents) AS netCents, SUM(i.gross_cents) AS grossCents
     FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${FILTER_SQL}
     GROUP BY i.product_id, i.product_name ORDER BY quantity DESC, name`,
    params,
  );

  const taxes = db.getAllSync<TaxSummary>(
    `SELECT t.tax_rate_bps AS rateBps, SUM(t.net_cents) AS netCents,
       SUM(t.tax_cents) AS taxCents, SUM(t.gross_cents) AS grossCents
     FROM order_tax_lines t JOIN orders o ON o.id = t.order_id WHERE ${FILTER_SQL}
     GROUP BY t.tax_rate_bps ORDER BY t.tax_rate_bps DESC`,
    params,
  );

  const paid = db.getAllSync<PaymentSummary>(
    `SELECT payment_method AS method, COUNT(*) AS orderCount, SUM(gross_cents) AS salesCents,
       SUM(donation_cents) AS donationCents, SUM(total_cents) AS totalCents
     FROM orders o WHERE ${FILTER_SQL} GROUP BY payment_method`,
    params,
  );
  const payments = (['CASH', 'CARD'] as const).map(
    (method) =>
      paid.find((p) => p.method === method) ??
      { method, orderCount: 0, salesCents: 0, donationCents: 0, totalCents: 0 },
  );

  return {
    filter,
    screenLabel: filter.screenId
      ? (db.getFirstSync<Screen>('SELECT id, name FROM screens WHERE id = ?', [filter.screenId])?.name ?? 'Unbekannt')
      : 'Alle Screens',
    ...totals,
    ...donations,
    itemCount: products.reduce((sum, p) => sum + p.quantity, 0),
    products,
    taxes,
    payments,
  };
}

/** Filterauswahl: aktive Screens und gelöschte, die an dem Tag noch Belege haben. */
export function listReportScreens(db: Db, date: string): Screen[] {
  const active = listScreens(db);
  const used = db.getAllSync<Screen>(
    'SELECT screen_id AS id, MAX(screen_name) AS name FROM orders WHERE business_date = ? GROUP BY screen_id',
    [date],
  );
  return [...active, ...used.filter((u) => !active.some((a) => a.id === u.id))];
}
