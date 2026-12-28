/**
 * Geldbeträge sind im gesamten Projekt ganzzahlige Cent-Werte.
 * Zwischenprodukte laufen über BigInt: exakt, ohne Float und ohne Überlauf.
 */
export type Cents = number;

export function assertCents(value: number, label = 'Betrag'): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} muss ein ganzzahliger Cent-Wert sein, war: ${value}`);
  }
}

/** (a * b) / divisor, kaufmännisch gerundet: ab ,5 vom Nullpunkt weg (Half-Up). */
export function mulDivHalfUp(a: number, b: number, divisor: number): number {
  assertCents(a, 'Faktor a');
  assertCents(b, 'Faktor b');
  assertCents(divisor, 'Divisor');
  if (divisor <= 0) throw new RangeError('Divisor muss größer als 0 sein');

  const product = BigInt(a) * BigInt(b);
  const negative = product < 0n;
  const absolute = negative ? -product : product;
  const d = BigInt(divisor);
  const rounded = Number((absolute * 2n + d) / (d * 2n));
  assertCents(rounded, 'Ergebnis');
  return negative && rounded !== 0 ? -rounded : rounded;
}

export function multiplyCents(unitCents: Cents, quantity: number): Cents {
  assertCents(unitCents);
  assertCents(quantity, 'Menge');
  const result = unitCents * quantity;
  assertCents(result, 'Produkt');
  return result;
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    assertCents(value);
    total += value;
  }
  assertCents(total, 'Summe');
  return total;
}

/**
 * Verteilt `total` centgenau nach Gewichten (Verfahren der größten Reste).
 * Die Summe der Anteile ist immer exakt `total`.
 */
export function allocateCents(total: Cents, weights: readonly number[]): Cents[] {
  assertCents(total, 'Gesamtbetrag');
  if (total < 0 || weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new RangeError('Verteilung erwartet nicht-negative ganze Zahlen');
  }
  const weightSum = BigInt(sumCents(weights));
  if (weightSum === 0n) {
    if (total !== 0) throw new RangeError('Betrag kann nicht auf Gewicht 0 verteilt werden');
    return weights.map(() => 0);
  }

  const parts = weights.map((weight, index) => {
    const raw = BigInt(total) * BigInt(weight);
    return { index, share: Number(raw / weightSum), remainder: raw % weightSum };
  });
  let rest = total - sumCents(parts.map((p) => p.share));

  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of byRemainder) {
    if (rest === 0) break;
    part.share += 1;
    rest -= 1;
  }
  return parts.map((p) => p.share);
}

/** 123456 -> "1234,56" (ohne Tausenderpunkt und Währung, z. B. für CSV) */
export function centsToDecimalString(cents: Cents): string {
  assertCents(cents);
  const digits = String(Math.abs(cents)).padStart(3, '0');
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)},${digits.slice(-2)}`;
}

/** 123456 -> "1.234,56 €" */
export function formatCents(cents: Cents): string {
  const [whole = '0', fraction = '00'] = centsToDecimalString(cents).split(',');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${fraction}\u00A0€`;
}

/**
 * Wandelt eine Eingabe wie "12", "12,5", "12.50" oder "1.234,50 €" in Cent um.
 * Arbeitet nur auf Zeichenketten. Ungültige oder mehrdeutige Eingaben ("1.234") -> null.
 */
export function parseCents(input: string): Cents | null {
  const text = input.replace(/[\s\u00A0€]/g, '');
  const normalized = /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(text) ? text.replace(/\./g, '') : text;
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(normalized);
  if (!match) return null;
  const cents = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  return Number.isSafeInteger(cents) ? cents : null;
}
