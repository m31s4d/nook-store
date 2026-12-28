import { newId, nowIso } from '@/utils/id';
import { assertCents } from '@/utils/money';
import { assertRateBps, type PriceType } from '@/utils/tax';

import type { Db } from './schema';

export interface TaxRate {
  id: string;
  name: string;
  rateBps: number;
  isActive: boolean;
}

export interface Product {
  id: string;
  name: string;
  priceCents: number;
  priceType: PriceType;
  taxRateId: string;
  category: string | null;
  color: string | null;
  sku: string | null;
  isArchived: boolean;
}

export interface ProductWithRate extends Product {
  rateBps: number;
}

export interface Screen {
  id: string;
  name: string;
}

type Draft<T extends { id: string }> = Omit<T, 'id'> & { id?: string };
type Row<T> = { [K in keyof T]: T[K] extends boolean ? number : T[K] };

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Bitte einen Namen eingeben.');
  return trimmed;
}

/* ---------- MwSt.-Sätze ---------- */

export function listTaxRates(db: Db): TaxRate[] {
  return db
    .getAllSync<Row<TaxRate>>(
      `SELECT id, name, rate_bps AS rateBps, is_active AS isActive
       FROM tax_rates ORDER BY is_active DESC, rate_bps DESC, name`,
    )
    .map((row) => ({ ...row, isActive: row.isActive === 1 }));
}

export function saveTaxRate(db: Db, draft: Draft<TaxRate>): string {
  const name = requireName(draft.name);
  assertRateBps(draft.rateBps);
  const id = draft.id ?? newId();
  const now = nowIso();
  db.runSync(
    `INSERT INTO tax_rates (id, name, rate_bps, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, rate_bps = excluded.rate_bps,
       is_active = excluded.is_active, updated_at = excluded.updated_at`,
    [id, name, draft.rateBps, draft.isActive ? 1 : 0, now, now],
  );
  return id;
}

/* ---------- Produkte ---------- */

const PRODUCT_COLUMNS = `
  p.id, p.name, p.price_cents AS priceCents, p.price_type AS priceType, p.tax_rate_id AS taxRateId,
  p.category, p.color, p.sku, p.is_archived AS isArchived, t.rate_bps AS rateBps`;

const toProduct = (row: Row<ProductWithRate>): ProductWithRate => ({ ...row, isArchived: row.isArchived === 1 });

export function listProducts(db: Db, options: { includeArchived: boolean }): ProductWithRate[] {
  return db
    .getAllSync<Row<ProductWithRate>>(
      `SELECT ${PRODUCT_COLUMNS} FROM products p JOIN tax_rates t ON t.id = p.tax_rate_id
       WHERE p.is_archived = 0 OR ? = 1
       ORDER BY p.is_archived, p.name COLLATE NOCASE`,
      [options.includeArchived ? 1 : 0],
    )
    .map(toProduct);
}

export function saveProduct(db: Db, draft: Draft<Product>): string {
  const name = requireName(draft.name);
  assertCents(draft.priceCents, 'Preis');
  const id = draft.id ?? newId();
  const now = nowIso();
  db.runSync(
    `INSERT INTO products
       (id, name, price_cents, price_type, tax_rate_id, category, color, sku, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, price_cents = excluded.price_cents, price_type = excluded.price_type,
       tax_rate_id = excluded.tax_rate_id, category = excluded.category, color = excluded.color,
       sku = excluded.sku, is_archived = excluded.is_archived, updated_at = excluded.updated_at`,
    [
      id, name, draft.priceCents, draft.priceType, draft.taxRateId,
      draft.category?.trim() || null, draft.color, draft.sku?.trim() || null,
      draft.isArchived ? 1 : 0, now, now,
    ],
  );
  return id;
}

/* ---------- Vorlagen-Screens ---------- */

export function listScreens(db: Db): Screen[] {
  return db.getAllSync<Screen>(
    'SELECT id, name FROM screens WHERE deleted_at IS NULL ORDER BY sort_order, created_at',
  );
}

export function createScreen(db: Db, name: string): string {
  const id = newId();
  const now = nowIso();
  db.runSync(
    `INSERT INTO screens (id, name, sort_order, created_at, updated_at)
     VALUES (?, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM screens), ?, ?)`,
    [id, requireName(name), now, now],
  );
  return id;
}

export function renameScreen(db: Db, id: string, name: string): void {
  db.runSync('UPDATE screens SET name = ?, updated_at = ? WHERE id = ?', [requireName(name), nowIso(), id]);
}

export function duplicateScreen(db: Db, sourceId: string, name: string): string {
  let id = '';
  db.withTransactionSync(() => {
    id = createScreen(db, name);
    setScreenProducts(db, id, listScreenProducts(db, sourceId).map((p) => p.id));
  });
  return id;
}

export function deleteScreen(db: Db, id: string): void {
  const now = nowIso();
  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE screen_tiles SET deleted_at = ?, updated_at = ? WHERE screen_id = ? AND deleted_at IS NULL',
      [now, now, id],
    );
    db.runSync('UPDATE screens SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
  });
}

/** Produkte eines Screens in Kachel-Reihenfolge, ohne archivierte. */
export function listScreenProducts(db: Db, screenId: string): ProductWithRate[] {
  return db
    .getAllSync<Row<ProductWithRate>>(
      `SELECT ${PRODUCT_COLUMNS}
       FROM screen_tiles s
       JOIN products p ON p.id = s.product_id
       JOIN tax_rates t ON t.id = p.tax_rate_id
       WHERE s.screen_id = ? AND s.deleted_at IS NULL AND p.is_archived = 0
       ORDER BY s.sort_order`,
      [screenId],
    )
    .map(toProduct);
}

/** Setzt Zuordnung und Reihenfolge der Kacheln auf genau die übergebene Liste. */
export function setScreenProducts(db: Db, screenId: string, productIds: readonly string[]): void {
  const now = nowIso();
  const existing = new Map(
    db
      .getAllSync<{ id: string; productId: string }>(
        'SELECT id, product_id AS productId FROM screen_tiles WHERE screen_id = ? AND deleted_at IS NULL',
        [screenId],
      )
      .map((tile) => [tile.productId, tile.id]),
  );

  productIds.forEach((productId, sortOrder) => {
    const tileId = existing.get(productId);
    if (tileId) {
      db.runSync('UPDATE screen_tiles SET sort_order = ?, updated_at = ? WHERE id = ?', [sortOrder, now, tileId]);
      existing.delete(productId);
    } else {
      db.runSync(
        `INSERT INTO screen_tiles (id, screen_id, product_id, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [newId(), screenId, productId, sortOrder, now, now],
      );
    }
  });
  for (const tileId of existing.values()) {
    db.runSync('UPDATE screen_tiles SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, tileId]);
  }
}
