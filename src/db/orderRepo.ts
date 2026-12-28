import type { Cart } from '@/store/useCartStore';
import { toDateKey, type DateKey } from '@/utils/date';
import { newId } from '@/utils/id';
import { assertCents } from '@/utils/money';
import { calculateSale, type PriceType, type TaxSummary } from '@/utils/tax';

import type { Screen } from './catalogRepo';
import type { Db } from './schema';

export type PaymentMethod = 'CASH' | 'CARD';
export const PAYMENT_LABELS: Record<PaymentMethod, string> = { CASH: 'Bar', CARD: 'Karte' };

export interface OrderHeader {
  id: string;
  receiptNumber: string;
  businessDate: DateKey;
  completedAt: string;
  screenId: string;
  screenName: string;
  paymentMethod: PaymentMethod;
  netCents: number;
  taxCents: number;
  grossCents: number;
  donationCents: number;
  totalCents: number;
}

export interface OrderItem {
  orderId: string;
  position: number;
  productId: string;
  productName: string;
  sku: string | null;
  quantity: number;
  unitPriceCents: number;
  priceType: PriceType;
  rateBps: number;
  netCents: number;
  taxCents: number;
  grossCents: number;
}

export interface OrderDetails extends OrderHeader {
  items: OrderItem[];
  taxes: TaxSummary[];
}

/** `screenId: null` bedeutet alle Screens. */
export interface OrderFilter {
  date: DateKey;
  screenId: string | null;
}

export const FILTER_SQL = 'o.business_date = ? AND (? IS NULL OR o.screen_id = ?)';
export const filterParams = ({ date, screenId }: OrderFilter) => [date, screenId, screenId];

const HEADER_COLUMNS = `
  o.id, o.receipt_number AS receiptNumber, o.business_date AS businessDate, o.completed_at AS completedAt,
  o.screen_id AS screenId, o.screen_name AS screenName, o.payment_method AS paymentMethod,
  o.net_cents AS netCents, o.tax_cents AS taxCents, o.gross_cents AS grossCents,
  o.donation_cents AS donationCents, o.total_cents AS totalCents`;

const ITEM_COLUMNS = `
  i.order_id AS orderId, i.position, i.product_id AS productId, i.product_name AS productName, i.sku,
  i.quantity, i.unit_price_cents AS unitPriceCents, i.price_type AS priceType, i.tax_rate_bps AS rateBps,
  i.net_cents AS netCents, i.tax_cents AS taxCents, i.gross_cents AS grossCents`;

/** Muss innerhalb der Beleg-Transaktion laufen: schlägt der Beleg fehl, entsteht keine Lücke. */
function nextReceiptNumber(db: Db, year: number, now: string): string {
  db.runSync(
    `INSERT INTO receipt_counters (id, year, last_number, created_at, updated_at) VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(year) DO UPDATE SET last_number = last_number + 1, updated_at = excluded.updated_at`,
    [newId(), year, now, now],
  );
  const row = db.getFirstSync<{ n: number }>('SELECT last_number AS n FROM receipt_counters WHERE year = ?', [year]);
  if (!row) throw new Error('Belegnummer konnte nicht vergeben werden.');
  return `${year}-${String(row.n).padStart(4, '0')}`;
}

/** Schließt einen Warenkorb ab und speichert ihn als unveränderlichen Beleg. Alles oder nichts. */
export function createOrder(
  db: Db,
  input: { screen: Screen; cart: Cart; paymentMethod: PaymentMethod; now?: Date },
): string {
  const { screen, cart, paymentMethod, now = new Date() } = input;
  assertCents(cart.donationCents, 'Spende');
  if (cart.lines.length === 0 && cart.donationCents === 0) throw new Error('Der Warenkorb ist leer.');

  const sale = calculateSale(cart.lines);
  const orderId = newId();
  const timestamp = now.toISOString();

  db.withTransactionSync(() => {
    const receiptNumber = nextReceiptNumber(db, now.getFullYear(), timestamp);

    cart.lines.forEach((line, index) => {
      const amounts = sale.lines[index]!;
      db.runSync(
        `INSERT INTO order_items
           (id, order_id, position, product_id, product_name, sku, quantity, unit_price_cents, price_type,
            tax_rate_bps, net_cents, tax_cents, gross_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId(), orderId, index + 1, line.productId, line.name, line.sku, line.quantity, line.unitPriceCents,
          line.priceType, line.rateBps, amounts.netCents, amounts.taxCents, amounts.grossCents, timestamp, timestamp,
        ],
      );
    });

    for (const tax of sale.taxes) {
      db.runSync(
        `INSERT INTO order_tax_lines
           (id, order_id, tax_rate_bps, net_cents, tax_cents, gross_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), orderId, tax.rateBps, tax.netCents, tax.taxCents, tax.grossCents, timestamp, timestamp],
      );
    }

    if (cart.donationCents > 0) {
      db.runSync(
        'INSERT INTO donations (id, order_id, amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [newId(), orderId, cart.donationCents, timestamp, timestamp],
      );
    }

    // Der Belegkopf kommt zuletzt und versiegelt den Beleg (siehe Trigger in schema.ts).
    db.runSync(
      `INSERT INTO orders
         (id, receipt_number, business_date, completed_at, screen_id, screen_name, payment_method,
          net_cents, tax_cents, gross_cents, donation_cents, total_cents, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId, receiptNumber, toDateKey(now), timestamp, screen.id, screen.name, paymentMethod,
        sale.netCents, sale.taxCents, sale.grossCents, cart.donationCents,
        sale.grossCents + cart.donationCents, timestamp, timestamp,
      ],
    );
  });
  return orderId;
}

export function getOrder(db: Db, id: string): OrderDetails | null {
  const header = db.getFirstSync<OrderHeader>(`SELECT ${HEADER_COLUMNS} FROM orders o WHERE o.id = ?`, [id]);
  if (!header) return null;
  return {
    ...header,
    items: db.getAllSync<OrderItem>(
      `SELECT ${ITEM_COLUMNS} FROM order_items i WHERE i.order_id = ? ORDER BY i.position`,
      [id],
    ),
    taxes: db.getAllSync<TaxSummary>(
      `SELECT tax_rate_bps AS rateBps, net_cents AS netCents, tax_cents AS taxCents, gross_cents AS grossCents
       FROM order_tax_lines WHERE order_id = ? ORDER BY tax_rate_bps DESC`,
      [id],
    ),
  };
}

export function listOrders(db: Db, filter: OrderFilter): OrderHeader[] {
  return db.getAllSync<OrderHeader>(
    `SELECT ${HEADER_COLUMNS} FROM orders o WHERE ${FILTER_SQL} ORDER BY o.completed_at, o.receipt_number`,
    filterParams(filter),
  );
}

export function listOrderItems(db: Db, filter: OrderFilter): OrderItem[] {
  return db.getAllSync<OrderItem>(
    `SELECT ${ITEM_COLUMNS} FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE ${FILTER_SQL} ORDER BY o.completed_at, o.receipt_number, i.position`,
    filterParams(filter),
  );
}

/** Ordnet Positionen ihrem Beleg zu. Die Reihenfolge innerhalb eines Belegs bleibt erhalten. */
export function groupItemsByOrder(items: readonly OrderItem[]): Map<string, OrderItem[]> {
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId);
    if (list) list.push(item);
    else itemsByOrder.set(item.orderId, [item]);
  }
  return itemsByOrder;
}
