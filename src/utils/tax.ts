import { allocateCents, assertCents, mulDivHalfUp, multiplyCents, sumCents, type Cents } from './money';

export type PriceType = 'GROSS' | 'NET';

/** Steuersätze in Basispunkten: 19 % = 1900, 2,6 % = 260. So bleibt alles ganzzahlig. */
export type RateBps = number;
const FULL_BPS = 10_000;

export interface TaxAmounts {
  netCents: Cents;
  taxCents: Cents;
  grossCents: Cents;
}

export interface TaxableLine {
  quantity: number;
  unitPriceCents: Cents;
  priceType: PriceType;
  rateBps: RateBps;
}

export interface TaxSummary extends TaxAmounts {
  rateBps: RateBps;
}

export interface SaleTotals extends TaxAmounts {
  /** Beträge je Position, gleiche Reihenfolge wie die Eingabe. Summe = Belegsumme. */
  lines: TaxAmounts[];
  /** Aufschlüsselung nach Steuersatz, absteigend sortiert. */
  taxes: TaxSummary[];
}

export function assertRateBps(rateBps: number): void {
  if (!Number.isSafeInteger(rateBps) || rateBps < 0 || rateBps > FULL_BPS) {
    throw new RangeError(`Ungültiger Steuersatz: ${rateBps}`);
  }
}

/** Zerlegt einen Betrag in Netto, Steuer und Brutto. Gerundet wird nur die Steuer. */
export function splitAmount(amountCents: Cents, priceType: PriceType, rateBps: RateBps): TaxAmounts {
  assertCents(amountCents);
  assertRateBps(rateBps);
  if (priceType === 'GROSS') {
    const taxCents = mulDivHalfUp(amountCents, rateBps, FULL_BPS + rateBps);
    return { netCents: amountCents - taxCents, taxCents, grossCents: amountCents };
  }
  const taxCents = mulDivHalfUp(amountCents, rateBps, FULL_BPS);
  return { netCents: amountCents, taxCents, grossCents: amountCents + taxCents };
}

/** Bruttopreis für eine Einheit (Anzeige auf der Kachel). */
export function unitGrossCents(line: Omit<TaxableLine, 'quantity'>): Cents {
  return splitAmount(line.unitPriceCents, line.priceType, line.rateBps).grossCents;
}

function addAmounts(items: readonly TaxAmounts[]): TaxAmounts {
  return {
    netCents: sumCents(items.map((i) => i.netCents)),
    taxCents: sumCents(items.map((i) => i.taxCents)),
    grossCents: sumCents(items.map((i) => i.grossCents)),
  };
}

/**
 * Berechnet einen Verkauf.
 *
 * Die Steuer wird je Beleg einmal pro Steuersatz und Preisart gerundet, nicht je Position.
 * Der gerundete Betrag wird danach centgenau auf die Positionen verteilt. Dadurch stimmen
 * Positionen, Belegsumme und Tagesbericht immer exakt überein.
 */
export function calculateSale(lines: readonly TaxableLine[]): SaleTotals {
  const lineResults: TaxAmounts[] = new Array(lines.length);
  const groups = new Map<string, { priceType: PriceType; rateBps: RateBps; indexes: number[] }>();

  const lineTotals = lines.map((line, index) => {
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      throw new RangeError(`Ungültige Menge: ${line.quantity}`);
    }
    if (line.unitPriceCents < 0) throw new RangeError('Preis darf nicht negativ sein');
    assertRateBps(line.rateBps);
    const key = `${line.rateBps}:${line.priceType}`;
    const group = groups.get(key);
    if (group) group.indexes.push(index);
    else groups.set(key, { priceType: line.priceType, rateBps: line.rateBps, indexes: [index] });
    return multiplyCents(line.unitPriceCents, line.quantity);
  });

  const byRate = new Map<RateBps, TaxAmounts[]>();
  for (const { priceType, rateBps, indexes } of groups.values()) {
    const amounts = indexes.map((i) => lineTotals[i]!);
    const groupResult = splitAmount(sumCents(amounts), priceType, rateBps);
    byRate.set(rateBps, [...(byRate.get(rateBps) ?? []), groupResult]);

    const taxShares = allocateCents(groupResult.taxCents, amounts);
    indexes.forEach((lineIndex, position) => {
      const amount = amounts[position]!;
      const taxCents = taxShares[position]!;
      lineResults[lineIndex] =
        priceType === 'GROSS'
          ? { netCents: amount - taxCents, taxCents, grossCents: amount }
          : { netCents: amount, taxCents, grossCents: amount + taxCents };
    });
  }

  const taxes = [...byRate.entries()]
    .map(([rateBps, amounts]) => ({ rateBps, ...addAmounts(amounts) }))
    .sort((a, b) => b.rateBps - a.rateBps);

  return { ...addAmounts(taxes), lines: lineResults, taxes };
}

/** 1900 -> "19 %", 260 -> "2,6 %" */
export function formatRate(rateBps: RateBps): string {
  return `${rateToDecimalString(rateBps)}\u00A0%`;
}

/** 1900 -> "19", 260 -> "2,6" */
export function rateToDecimalString(rateBps: RateBps): string {
  assertRateBps(rateBps);
  const digits = String(rateBps).padStart(3, '0');
  const fraction = digits.slice(-2).replace(/0+$/, '');
  return fraction ? `${digits.slice(0, -2)},${fraction}` : digits.slice(0, -2);
}

/** "19" -> 1900, "2,6" -> 260, ungültig -> null */
export function parseRate(input: string): RateBps | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(input.replace(/[\s\u00A0%]/g, ''));
  if (!match) return null;
  const bps = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  return bps <= FULL_BPS ? bps : null;
}
