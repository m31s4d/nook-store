import { createScreen, saveProduct, saveTaxRate, setScreenProducts } from './catalogRepo';
import type { Db } from './schema';

/** Startdaten für das POC. Läuft nur, solange noch kein Steuersatz existiert. */
export function seedIfEmpty(db: Db): void {
  if (db.getFirstSync('SELECT id FROM tax_rates LIMIT 1')) return;

  db.withTransactionSync(() => {
    const standard = saveTaxRate(db, { name: 'Regelsatz', rateBps: 1900, isActive: true });
    const reduced = saveTaxRate(db, { name: 'Ermäßigt', rateBps: 700, isActive: true });
    saveTaxRate(db, { name: 'Steuerfrei', rateBps: 0, isActive: true });

    const product = (name: string, priceCents: number, taxRateId: string, category: string, color: string) =>
      saveProduct(db, {
        name, priceCents, priceType: 'GROSS', taxRateId, category, color, sku: null, isArchived: false,
      });

    const honey = product('Honig 500 g', 750, reduced, 'Lebensmittel', '#facc15');
    const jam = product('Marmelade', 450, reduced, 'Lebensmittel', '#ef4444');
    const bread = product('Bauernbrot', 520, reduced, 'Lebensmittel', '#fb923c');
    const candle = product('Kerze', 990, standard, 'Handwerk', '#a78bfa');
    const soap = product('Naturseife', 590, standard, 'Handwerk', '#22c55e');

    setScreenProducts(db, createScreen(db, 'Markt 1'), [honey, jam, bread, candle]);
    setScreenProducts(db, createScreen(db, 'Markt 2'), [candle, soap, honey]);
  });
}
