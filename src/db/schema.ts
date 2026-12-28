import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Nur der synchrone Teil der expo-sqlite-API. Ein Checkout läuft damit ohne
 * Unterbrechung durch, und Tests können dieselben Abfragen gegen Node-SQLite ausführen.
 */
export type Db = Pick<
  SQLiteDatabase,
  'execSync' | 'runSync' | 'getFirstSync' | 'getAllSync' | 'withTransactionSync'
>;

/**
 * Konventionen:
 *  - id = UUID v4, created_at/updated_at = ISO-8601 in UTC
 *  - Geld = INTEGER in Cent, Steuersatz = INTEGER in Basispunkten (1900 = 19 %)
 *  - Screens und Kacheln werden weich gelöscht (deleted_at), damit ein späterer Sync Löschungen sieht
 *  - Belegtabellen speichern Kopien aller Namen, Preise und Sätze und sind per Trigger unveränderlich
 */
const V1_INITIAL = `
CREATE TABLE tax_rates (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  rate_bps    INTEGER NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE products (
  id           TEXT PRIMARY KEY NOT NULL,
  name         TEXT NOT NULL,
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  price_type   TEXT NOT NULL CHECK (price_type IN ('GROSS', 'NET')),
  tax_rate_id  TEXT NOT NULL REFERENCES tax_rates(id) ON DELETE RESTRICT,
  category     TEXT,
  color        TEXT,
  sku          TEXT,
  is_archived  INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;
CREATE INDEX idx_products_tax_rate ON products(tax_rate_id);

CREATE TABLE screens (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;

CREATE TABLE screen_tiles (
  id          TEXT PRIMARY KEY NOT NULL,
  screen_id   TEXT NOT NULL REFERENCES screens(id) ON DELETE RESTRICT,
  product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_tiles_unique ON screen_tiles(screen_id, product_id) WHERE deleted_at IS NULL;

CREATE TABLE app_settings (
  id          TEXT PRIMARY KEY NOT NULL,
  key         TEXT NOT NULL UNIQUE,
  value       TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE receipt_counters (
  id           TEXT PRIMARY KEY NOT NULL,
  year         INTEGER NOT NULL UNIQUE,
  last_number  INTEGER NOT NULL CHECK (last_number >= 0),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;

CREATE TABLE orders (
  id              TEXT PRIMARY KEY NOT NULL,
  receipt_number  TEXT NOT NULL UNIQUE,
  business_date   TEXT NOT NULL,
  completed_at    TEXT NOT NULL,
  screen_id       TEXT NOT NULL REFERENCES screens(id) ON DELETE RESTRICT,
  screen_name     TEXT NOT NULL,
  payment_method  TEXT NOT NULL CHECK (payment_method IN ('CASH', 'CARD')),
  net_cents       INTEGER NOT NULL CHECK (net_cents >= 0),
  tax_cents       INTEGER NOT NULL CHECK (tax_cents >= 0),
  gross_cents     INTEGER NOT NULL CHECK (gross_cents = net_cents + tax_cents),
  donation_cents  INTEGER NOT NULL DEFAULT 0 CHECK (donation_cents >= 0),
  total_cents     INTEGER NOT NULL CHECK (total_cents = gross_cents + donation_cents),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
) STRICT;
CREATE INDEX idx_orders_day ON orders(business_date, screen_id);

CREATE TABLE order_items (
  id                TEXT PRIMARY KEY NOT NULL,
  order_id          TEXT NOT NULL REFERENCES orders(id) DEFERRABLE INITIALLY DEFERRED,
  position          INTEGER NOT NULL,
  product_id        TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name      TEXT NOT NULL,
  sku               TEXT,
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents  INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  price_type        TEXT NOT NULL CHECK (price_type IN ('GROSS', 'NET')),
  tax_rate_bps      INTEGER NOT NULL CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  net_cents         INTEGER NOT NULL,
  tax_cents         INTEGER NOT NULL,
  gross_cents       INTEGER NOT NULL CHECK (gross_cents = net_cents + tax_cents),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (order_id, position)
) STRICT;

CREATE TABLE order_tax_lines (
  id            TEXT PRIMARY KEY NOT NULL,
  order_id      TEXT NOT NULL REFERENCES orders(id) DEFERRABLE INITIALLY DEFERRED,
  tax_rate_bps  INTEGER NOT NULL CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  net_cents     INTEGER NOT NULL,
  tax_cents     INTEGER NOT NULL,
  gross_cents   INTEGER NOT NULL CHECK (gross_cents = net_cents + tax_cents),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (order_id, tax_rate_bps)
) STRICT;

CREATE TABLE donations (
  id            TEXT PRIMARY KEY NOT NULL,
  order_id      TEXT NOT NULL REFERENCES orders(id) DEFERRABLE INITIALLY DEFERRED,
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
) STRICT;
CREATE INDEX idx_donations_order ON donations(order_id);

${immutabilityTriggers()}
`;

/**
 * Sperrt UPDATE und DELETE auf allen Belegtabellen. Positionen werden vor dem Belegkopf
 * eingefügt (Fremdschlüssel greifen erst beim COMMIT). Sobald der Kopf existiert, ist der
 * Beleg damit auch gegen nachträglich ergänzte Positionen geschützt.
 */
function immutabilityTriggers(): string {
  const locked = ['orders', 'order_items', 'order_tax_lines', 'donations'].flatMap((table) =>
    ['UPDATE', 'DELETE'].map(
      (action) => `
CREATE TRIGGER trg_${table}_no_${action.toLowerCase()} BEFORE ${action} ON ${table}
BEGIN SELECT RAISE(ABORT, 'Abgeschlossene Belege sind unveränderlich'); END;`,
    ),
  );
  const sealed = ['order_items', 'order_tax_lines', 'donations'].map(
    (table) => `
CREATE TRIGGER trg_${table}_sealed BEFORE INSERT ON ${table}
WHEN EXISTS (SELECT 1 FROM orders WHERE id = NEW.order_id)
BEGIN SELECT RAISE(ABORT, 'Abgeschlossene Belege sind unveränderlich'); END;`,
  );
  return [...locked, ...sealed].join('\n');
}

/** Index + 1 = Schemaversion. Ausgelieferte Einträge nie ändern, nur neue anhängen. */
export const MIGRATIONS: readonly string[] = [V1_INITIAL];

/** Bringt die Datenbank auf den aktuellen Stand. Mehrfaches Aufrufen ist unschädlich. */
export function migrate(db: Db): void {
  // foreign_keys gilt je Verbindung. synchronous=FULL: ein Beleg übersteht auch einen Stromausfall.
  db.execSync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');

  const current = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (current > MIGRATIONS.length) {
    throw new Error(
      `Die Datenbank (Version ${current}) ist neuer als die App (Version ${MIGRATIONS.length}). Bitte die App aktualisieren.`,
    );
  }
  for (let version = current; version < MIGRATIONS.length; version++) {
    db.withTransactionSync(() => {
      db.execSync(MIGRATIONS[version]!);
      db.execSync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
