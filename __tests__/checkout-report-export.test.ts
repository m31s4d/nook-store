import * as Print from 'expo-print';

import { createNodeDb } from './helpers/nodeDb';

import {
  createScreen, deleteScreen, duplicateScreen, listProducts, listScreenProducts, listScreens, saveProduct,
  setScreenProducts, type ProductWithRate,
} from '@/db/catalogRepo';
import { createOrder, getOrder, listOrderItems, listOrders } from '@/db/orderRepo';
import { getDailyReport, listReportScreens } from '@/db/reportRepo';
import { migrate, MIGRATIONS, type Db } from '@/db/schema';
import { seedIfEmpty } from '@/db/seed';
import { getBusinessInfo, saveBusinessInfo } from '@/db/settingsRepo';
import { buildDailyCsv, csvText, escapeCsv } from '@/services/csvExport';
import { buildDailyReportHtml, buildReceiptHtml, shareDailyPdf } from '@/services/pdfExport';
import { EMPTY_CART, selectCart, useCartStore, type Cart } from '@/store/useCartStore';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class { create() {} },
  File: class { uri = 'file://export'; async move() {} },
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async () => {} }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn(async () => ({ uri: 'file://print' })) }));
jest.mock('expo-sqlite/kv-store', () => {
  const values = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItemSync: (k: string) => values.get(k) ?? null,
      setItemSync: (k: string, v: string) => values.set(k, v),
      removeItemSync: (k: string) => values.delete(k),
    },
  };
});

let db: Db;
const store = () => useCartStore.getState();
const cartOf = (screenId: string): Cart => selectCart(screenId)(store());
const product = (name: string): ProductWithRate => listProducts(db, { includeArchived: true }).find((p) => p.name === name)!;
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour);

beforeEach(() => {
  db = createNodeDb();
  migrate(db);
  seedIfEmpty(db);
  useCartStore.setState({ activeScreenId: null, carts: {} });
});

describe('Datenbank', () => {
  it('ist mehrfach migrierbar und legt Startdaten nur einmal an', () => {
    migrate(db);
    seedIfEmpty(db);
    expect(db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version).toBe(MIGRATIONS.length);
    expect(listScreens(db).map((s) => s.name)).toEqual(['Markt 1', 'Markt 2']);
  });

  it('verweigert eine neuere Datenbank', () => {
    db.execSync('PRAGMA user_version = 99');
    expect(() => migrate(db)).toThrow('neuer als die App');
  });

  it('dupliziert Screens samt Reihenfolge und nimmt archivierte Produkte von den Kacheln', () => {
    const [source] = listScreens(db);
    const copy = duplicateScreen(db, source!.id, 'Kopie');
    const names = () => listScreenProducts(db, copy).map((p) => p.name);
    expect(names()).toEqual(['Honig 500 g', 'Marmelade', 'Bauernbrot', 'Kerze']);
    setScreenProducts(db, copy, [product('Kerze').id, product('Honig 500 g').id]);
    expect(names()).toEqual(['Kerze', 'Honig 500 g']);
    saveProduct(db, { ...product('Kerze'), isArchived: true });
    expect(names()).toEqual(['Honig 500 g']);
    expect(listScreenProducts(db, source!.id)).toHaveLength(3);
  });
});

describe('Warenkörbe', () => {
  it('hält die Körbe je Screen getrennt', () => {
    const [a, b] = listScreens(db).map((s) => s.id) as [string, string];
    store().addProduct(a, product('Kerze'));
    store().addProduct(a, product('Kerze'));
    store().setActiveScreen(b);
    store().addProduct(b, product('Naturseife'));
    store().setDonation(b, 250);
    expect(cartOf(a).lines.map((l) => [l.name, l.quantity])).toEqual([['Kerze', 2]]);
    store().clearCart(b);
    expect(cartOf(b)).toBe(EMPTY_CART);
    expect(cartOf(a).lines).toHaveLength(1);
  });

  it('ändert Mengen und entfernt Positionen bei 0', () => {
    store().addProduct('s', product('Kerze'));
    const key = cartOf('s').lines[0]!.key;
    store().changeQuantity('s', key, 1);
    expect(cartOf('s').lines[0]!.quantity).toBe(2);
    store().changeQuantity('s', key, -2);
    expect(cartOf('s').lines).toEqual([]);
  });

  it('führt einen geänderten Preis als neue Position', () => {
    store().addProduct('s', product('Kerze'));
    saveProduct(db, { ...product('Kerze'), priceCents: 1190 });
    store().addProduct('s', product('Kerze'));
    expect(cartOf('s').lines.map((l) => l.unitPriceCents)).toEqual([990, 1190]);
  });
});

describe('Checkout', () => {
  const sell = (screenIndex: number, names: string[], donationCents: number, paymentMethod: 'CASH' | 'CARD', now: Date) => {
    const screen = listScreens(db)[screenIndex]!;
    names.forEach((name) => store().addProduct(screen.id, product(name)));
    store().setDonation(screen.id, donationCents);
    const id = createOrder(db, { screen, cart: cartOf(screen.id), paymentMethod, now });
    store().clearCart(screen.id);
    return id;
  };

  it('vergibt fortlaufende Nummern je Jahr und lässt bei Fehlern keine Lücke', () => {
    const number = (id: string) => getOrder(db, id)!.receiptNumber;
    expect(number(sell(0, ['Kerze'], 0, 'CASH', at(26)))).toBe('2026-0001');
    const screen = { id: 'gibt-es-nicht', name: 'X' };
    store().addProduct('tmp', product('Kerze'));
    expect(() => createOrder(db, { screen, cart: cartOf('tmp'), paymentMethod: 'CASH', now: at(26) })).toThrow();
    expect(number(sell(0, ['Kerze'], 0, 'CASH', at(26)))).toBe('2026-0002');
    expect(number(sell(0, ['Kerze'], 0, 'CASH', new Date(2027, 0, 1, 0, 5)))).toBe('2027-0001');
    expect(db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM order_items')?.n).toBe(3);
  });

  it('lehnt einen leeren Korb ab, erlaubt aber eine reine Spende', () => {
    expect(() => sell(0, [], 0, 'CASH', at(26))).toThrow('leer');
    const order = getOrder(db, sell(0, [], 500, 'CASH', at(26)))!;
    expect(order).toMatchObject({ grossCents: 0, donationCents: 500, totalCents: 500, items: [], taxes: [] });
  });

  it('macht Belege unveränderlich und unabhängig vom Katalog', () => {
    const id = sell(0, ['Honig 500 g'], 100, 'CASH', at(26));
    const before = getOrder(db, id);
    saveProduct(db, { ...product('Honig 500 g'), name: 'Neuer Name', priceCents: 1 });
    expect(getOrder(db, id)).toEqual(before);

    for (const table of ['orders', 'order_items', 'order_tax_lines', 'donations']) {
      expect(() => db.runSync(`UPDATE ${table} SET updated_at = 'x'`)).toThrow('unveränderlich');
      expect(() => db.runSync(`DELETE FROM ${table}`)).toThrow('unveränderlich');
    }
    expect(() =>
      db.runSync("INSERT INTO donations VALUES ('n', ?, 1, 'x', 'x')", [id]),
    ).toThrow('unveränderlich');
  });

  describe('Tagesabschluss und Export', () => {
    beforeEach(() => {
      sell(0, ['Honig 500 g', 'Honig 500 g', 'Kerze'], 200, 'CASH', at(26, 9)); // 24,90 + 2,00
      sell(1, ['Naturseife'], 0, 'CARD', at(26, 11)); // 5,90
      sell(1, [], 1000, 'CASH', at(26, 23)); // nur Spende
      sell(0, ['Bauernbrot'], 0, 'CASH', at(27, 0)); // Folgetag
    });

    it('wertet alle Screens aus', () => {
      const report = getDailyReport(db, { date: '2026-12-26', screenId: null });
      expect(report).toMatchObject({
        customerCount: 3, itemCount: 4, grossCents: 3080, donationCents: 1200, donationCount: 2, totalCents: 4280,
      });
      expect(report.taxes).toEqual([
        { rateBps: 1900, netCents: 832 + 496, taxCents: 158 + 94, grossCents: 1580 },
        { rateBps: 700, netCents: 1402, taxCents: 98, grossCents: 1500 },
      ]);
      expect(report.payments).toEqual([
        { method: 'CASH', orderCount: 2, salesCents: 2490, donationCents: 1200, totalCents: 3690 },
        { method: 'CARD', orderCount: 1, salesCents: 590, donationCents: 0, totalCents: 590 },
      ]);
      expect(report.products[0]).toMatchObject({ name: 'Honig 500 g', quantity: 2, grossCents: 1500 });
    });

    it('filtert nach Screen, auch wenn er gelöscht wurde', () => {
      const id = listScreens(db)[1]!.id;
      deleteScreen(db, id);
      createScreen(db, 'Markt 3');
      expect(listReportScreens(db, '2026-12-26').map((s) => s.name)).toEqual(['Markt 1', 'Markt 3', 'Markt 2']);
      expect(getDailyReport(db, { date: '2026-12-26', screenId: id }))
        .toMatchObject({ screenLabel: 'Markt 2', customerCount: 2, grossCents: 590, totalCents: 1590 });
    });

    it('liefert für einen leeren Tag Nullen', () => {
      expect(getDailyReport(db, { date: '2020-01-01', screenId: null }))
        .toMatchObject({ customerCount: 0, itemCount: 0, grossCents: 0, totalCents: 0, products: [], taxes: [] });
    });

    it('erzeugt eine CSV, deren Summen zum Bericht passen', () => {
      const filter = { date: '2026-12-26', screenId: null };
      const csv = buildDailyCsv(listOrders(db, filter), listOrderItems(db, filter));
      expect([...Buffer.from(csv, 'utf8').subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);

      const rows = csv.slice(1).trimEnd().split('\r\n').map((row) => row.split(';'));
      expect(new Set(rows.map((r) => r.length))).toEqual(new Set([16]));
      expect(rows[1]!.join(';')).toBe(
        'SALE;2026-0001;26.12.2026;09:00:00;Markt 1;Bar;1;Honig 500 g;;2;7,50;Brutto;7;14,02;0,98;15,00',
      );
      expect(rows[3]!.join(';')).toBe(
        'DONATION;2026-0001;26.12.2026;09:00:00;Markt 1;Bar;;Spende/Zuwendung;;1;2,00;;;;;2,00',
      );
      const sum = (type: string) =>
        rows.filter((r) => r[0] === type).reduce((total, r) => total + Number(r[15]!.replace(',', '')), 0);
      expect(sum('SALE')).toBe(3080);
      expect(sum('DONATION')).toBe(1200);
    });

    it('maskiert Sonderzeichen in CSV und PDF', () => {
      expect(escapeCsv('A;"B"\n')).toBe('"A;""B""\n"');
      expect(csvText('=1+1')).toBe("'=1+1");

      saveProduct(db, { ...product('Kerze'), name: '<b>A & B</b>' });
      saveBusinessInfo(db, { ...getBusinessInfo(db), name: 'Müller & <Söhne>' });
      const order = getOrder(db, sell(0, ['<b>A & B</b>'], 100, 'CASH', at(26)))!;
      const html = buildReceiptHtml(order, getBusinessInfo(db));
      expect(html).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;');
      expect(html).toContain('Müller &amp; &lt;Söhne&gt;');
      expect(html).not.toContain('<b>A');
    });

    const dailyHtml = (screenId: string | null = null) => {
      const filter = { date: '2026-12-26', screenId };
      return buildDailyReportHtml(
        getDailyReport(db, filter), getBusinessInfo(db), listOrders(db, filter), listOrderItems(db, filter),
      );
    };

    it('zeigt alle Kennzahlen im Tagesbericht', () => {
      // Nur die Gesamtaufstellung: Produkte stehen auch im Abschnitt "Transaktionen".
      const html = dailyHtml().split('Transaktionen</h2>')[0];
      for (const text of ['Tagesabschluss 26.12.2026', '42,80\u00A0€', '30,80\u00A0€', '12,00\u00A0€', '36,90\u00A0€', '19\u00A0%', 'Naturseife']) {
        expect(html).toContain(text);
      }
    });

    /** Sichtbarer Text ohne Tags. Das geschützte Leerzeichen der Beträge bleibt erhalten. */
    const visibleText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();
    /** HTML hinter der Überschrift "Transaktionen", ohne Fußzeile; leer, wenn der Abschnitt fehlt. */
    const transactions = (html: string) =>
      (html.split(/<h2[^>]*>\s*Transaktionen\s*<\/h2>/)[1] ?? '').split(/<footer|<\/body>/)[0]!;
    /** Ein Text je Beleg, beginnend mit seiner Überschrift. */
    const blocks = (html: string) =>
      visibleText(transactions(html)).split(/(?=\d{4}-\d{4} · )/).map((b) => b.trim()).filter(Boolean);

    it('listet nach den Gesamtaufstellungen jeden Beleg in zeitlicher Reihenfolge mit Überschrift', () => {
      sell(1, ['Kerze'], 0, 'CARD', at(26, 8)); // zuletzt erfasst, zeitlich zuerst
      const html = dailyHtml();

      expect(html).toMatch(/<h2[^>]*>\s*Verkaufte Produkte\s*<\/h2>[\s\S]*<h2[^>]*>\s*Transaktionen\s*<\/h2>/);
      expect(transactions(html)).not.toContain('<h2>Zahlungsarten');
      expect(blocks(html).map((b) => b.split(' Menge ')[0])).toEqual([
        '2026-0005 · 08:00 Uhr · Markt 2 · Karte',
        '2026-0001 · 09:00 Uhr · Markt 1 · Bar',
        '2026-0002 · 11:00 Uhr · Markt 2 · Karte',
        '2026-0003 · 23:00 Uhr · Markt 2 · Bar',
      ]);
    });

    it('zeigt je Beleg Produkte, Spende und Summe, auch bei einer reinen Spende', () => {
      const [first = '', second = '', third = ''] = blocks(dailyHtml());

      expect(first).toBe(
        '2026-0001 · 09:00 Uhr · Markt 1 · Bar Menge Produkt Einzelpreis Brutto ' +
          '2 Honig 500 g 7,50\u00A0€ 15,00\u00A0€ 1 Kerze 9,90\u00A0€ 9,90\u00A0€ ' +
          'Spende/Zuwendung 2,00\u00A0€ Summe 26,90\u00A0€',
      );
      expect(second).toBe(
        '2026-0002 · 11:00 Uhr · Markt 2 · Karte Menge Produkt Einzelpreis Brutto ' +
          '1 Naturseife 5,90\u00A0€ 5,90\u00A0€ Summe 5,90\u00A0€',
      );
      expect(third).toBe(
        '2026-0003 · 23:00 Uhr · Markt 2 · Bar Menge Produkt Einzelpreis Brutto ' +
          'Spende/Zuwendung 10,00\u00A0€ Summe 10,00\u00A0€',
      );
    });

    it('kennzeichnet im Belegblock nur Nettopreise mit "netto"', () => {
      saveProduct(db, { ...product('Naturseife'), priceType: 'NET' });
      sell(1, ['Naturseife', 'Kerze'], 0, 'CASH', at(26, 23));
      const last = blocks(dailyHtml()).at(-1) ?? '';

      expect(last).toContain('1 Naturseife 5,90\u00A0€ netto 7,02\u00A0€');
      expect(last).toContain('1 Kerze 9,90\u00A0€ 9,90\u00A0€ Summe 16,92\u00A0€');
    });

    it('zeigt bei Screen-Filter nur dessen Belege, deren Summen die Einnahmen ergeben', () => {
      const html = dailyHtml(listScreens(db)[1]!.id);

      expect(visibleText(html)).toContain('Einnahmen gesamt 15,90\u00A0€');
      expect(blocks(html).map((b) => [b.slice(0, 9), b.split(' Summe ')[1]])).toEqual([
        ['2026-0002', '5,90\u00A0€'],
        ['2026-0003', '10,00\u00A0€'],
      ]);
    });

    it('übernimmt den Screen-Filter beim Teilen des PDFs', async () => {
      const report = getDailyReport(db, { date: '2026-12-26', screenId: listScreens(db)[1]!.id });
      await shareDailyPdf(db, report, getBusinessInfo(db));
      const { html = '' } = jest.mocked(Print.printToFileAsync).mock.lastCall![0]!;

      expect(blocks(html).map((b) => b.slice(0, 9))).toEqual(['2026-0002', '2026-0003']);
    });

    it('maskiert Produkt- und Screennamen im Abschnitt Transaktionen', () => {
      createScreen(db, '<i>Stand</i>');
      saveProduct(db, { ...product('Kerze'), name: '<b>A & B</b>' });
      sell(2, ['<b>A & B</b>'], 0, 'CASH', at(26, 12));
      const section = transactions(dailyHtml());

      expect(section).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;');
      expect(section).toContain('&lt;i&gt;Stand&lt;/i&gt;');
      expect(section).not.toContain('<b>A');
      expect(section).not.toContain('<i>');
    });
  });
});
