import { allocateCents, centsToDecimalString, formatCents, mulDivHalfUp, parseCents, sumCents } from '@/utils/money';
import { calculateSale, formatRate, parseRate, splitAmount, type TaxableLine } from '@/utils/tax';

describe('money', () => {
  it('rundet kaufmännisch (Half-Up), auch bei negativen Werten', () => {
    expect(mulDivHalfUp(5, 1, 10)).toBe(1); // 0,5 -> 1
    expect(mulDivHalfUp(4, 1, 10)).toBe(0);
    expect(mulDivHalfUp(25, 1, 10)).toBe(3); // 2,5 -> 3 (nicht 2 wie beim Bankers Rounding)
    expect(mulDivHalfUp(-5, 1, 10)).toBe(-1);
  });

  it('bleibt exakt, wenn das Zwischenprodukt größer als 2^53 ist', () => {
    expect(mulDivHalfUp(9_007_199_254_740_991, 1900, 1900)).toBe(9_007_199_254_740_991);
  });

  it('weist Float-Werte ab', () => {
    expect(() => sumCents([10, 0.1])).toThrow(RangeError);
    expect(() => mulDivHalfUp(1.5, 1, 1)).toThrow(RangeError);
  });

  it('verteilt centgenau', () => {
    expect(allocateCents(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateCents(0, [0, 0])).toEqual([0, 0]);
  });

  it.each([
    ['12', 1200], ['12,5', 1250], ['12.50', 1250], ['1.234,50 €', 123450], ['0,29', 29], ['0', 0],
  ])('liest "%s" als %i Cent', (input, cents) => expect(parseCents(input)).toBe(cents));

  it.each(['', 'abc', '1,234', '1.234', '-5', '1,2,3'])('lehnt "%s" ab', (input) => {
    expect(parseCents(input)).toBeNull();
  });

  it('formatiert Beträge', () => {
    expect(formatCents(123456789)).toBe('1.234.567,89\u00A0€');
    expect(formatCents(5)).toBe('0,05\u00A0€');
    expect(centsToDecimalString(-150)).toBe('-1,50');
  });
});

describe('tax', () => {
  const line = (quantity: number, unitPriceCents: number, rateBps: number, priceType: 'GROSS' | 'NET' = 'GROSS'): TaxableLine =>
    ({ quantity, unitPriceCents, rateBps, priceType });

  it('rechnet Brutto und Netto in beide Richtungen', () => {
    expect(splitAmount(11900, 'GROSS', 1900)).toEqual({ netCents: 10000, taxCents: 1900, grossCents: 11900 });
    expect(splitAmount(10000, 'NET', 700)).toEqual({ netCents: 10000, taxCents: 700, grossCents: 10700 });
    expect(splitAmount(500, 'GROSS', 0)).toEqual({ netCents: 500, taxCents: 0, grossCents: 500 });
  });

  it('rundet die Steuer einmal je Steuersatz, nicht je Position', () => {
    // 3 Positionen zu je 0,08 € netto: einzeln 3 × 0,02 € = 0,06 €, zusammen 0,0456 € -> 0,05 €
    const sale = calculateSale([line(1, 8, 1900, 'NET'), line(1, 8, 1900, 'NET'), line(1, 8, 1900, 'NET')]);
    expect(sale.taxCents).toBe(5);
    expect(sale.lines.map((l) => l.taxCents)).toEqual([2, 2, 1]);
  });

  it('schlüsselt gemischte Sätze und Preisarten auf', () => {
    const sale = calculateSale([line(2, 750, 700), line(1, 990, 1900), line(1, 1000, 1900, 'NET')]);
    expect(sale.taxes).toEqual([
      { rateBps: 1900, netCents: 832 + 1000, taxCents: 158 + 190, grossCents: 990 + 1190 },
      { rateBps: 700, netCents: 1402, taxCents: 98, grossCents: 1500 },
    ]);
    expect(sale.grossCents).toBe(3680);
  });

  it('hält für viele zufällige Körbe alle Summen konsistent', () => {
    let seed = 42;
    const random = (max: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % max;
    for (let run = 0; run < 2000; run++) {
      const lines = Array.from({ length: 1 + random(8) }, () =>
        line(1 + random(20), random(10_000), [0, 260, 700, 1900][random(4)]!, random(2) ? 'GROSS' : 'NET'));
      const sale = calculateSale(lines);
      for (const key of ['netCents', 'taxCents', 'grossCents'] as const) {
        expect(sumCents(sale.lines.map((l) => l[key]))).toBe(sale[key]);
        expect(sumCents(sale.taxes.map((t) => t[key]))).toBe(sale[key]);
      }
      expect(sale.netCents + sale.taxCents).toBe(sale.grossCents);
      sale.lines.forEach((amounts, i) => {
        // Der Kunde zahlt bei Bruttopreisen exakt Menge × Preis.
        const input = lines[i]!;
        const expected = input.quantity * input.unitPriceCents;
        expect(input.priceType === 'GROSS' ? amounts.grossCents : amounts.netCents).toBe(expected);
      });
    }
  });

  it('liest und formatiert Steuersätze', () => {
    expect(parseRate('19')).toBe(1900);
    expect(parseRate('2,6 %')).toBe(260);
    expect(parseRate('101')).toBeNull();
    expect(formatRate(260)).toBe('2,6\u00A0%');
    expect(formatRate(0)).toBe('0\u00A0%');
  });
});
