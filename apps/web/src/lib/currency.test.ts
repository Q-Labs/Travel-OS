import { describe, expect, it } from 'vitest';
import { convertAmount, fmtMoneyIn, fmtMoneyExact, fmtRate, fromMinor, minorDigits, toMinor } from './currency';
import type { RateTable } from './currency';

const TABLE: RateTable = { base: 'USD', rates: { EUR: 0.92, JPY: 155, MAD: 10 } };

describe('convertAmount', () => {
  it('returns the amount unchanged for a same-currency conversion', () => {
    expect(convertAmount(100, 'EUR', 'EUR', TABLE)).toBe(100);
  });

  it('converts from the base currency', () => {
    expect(convertAmount(100, 'USD', 'EUR', TABLE)).toBeCloseTo(92);
  });

  it('converts to the base currency', () => {
    expect(convertAmount(92, 'EUR', 'USD', TABLE)).toBeCloseTo(100);
  });

  it('converts between two non-base currencies', () => {
    // 92 EUR -> 100 USD -> 15500 JPY
    expect(convertAmount(92, 'EUR', 'JPY', TABLE)).toBeCloseTo(15500);
  });

  it('returns null when the source rate is unknown', () => {
    expect(convertAmount(100, 'GBP', 'USD', TABLE)).toBeNull();
  });

  it('returns null when the target rate is unknown', () => {
    expect(convertAmount(100, 'USD', 'GBP', TABLE)).toBeNull();
  });

  it('returns null when both rates are unknown', () => {
    expect(convertAmount(100, 'GBP', 'CHF', TABLE)).toBeNull();
  });
});

describe('fmtMoneyIn', () => {
  it('formats in the given currency', () => {
    expect(fmtMoneyIn(1240, 'EUR')).toContain('1,240');
    expect(fmtMoneyIn(1240, 'USD')).toContain('$');
  });

  it('rounds to whole units', () => {
    expect(fmtMoneyIn(1240.7, 'USD')).not.toContain('.');
  });

  it('falls back to a plain rendering for an unknown currency code', () => {
    expect(fmtMoneyIn(1240, 'XXXX')).toContain('1,240');
  });
});

describe('minor units', () => {
  it('knows how many decimals a currency has, and takes 2 for a code nobody knows', () => {
    expect(minorDigits('USD')).toBe(2);
    expect(minorDigits('JPY')).toBe(0);
    expect(minorDigits('nope')).toBe(2);
  });

  it('turns an amount into whole units and back, rounding the number as it is written', () => {
    expect(toMinor(73.78, 'USD')).toBe(7378);
    expect(toMinor(1.005, 'USD')).toBe(101);
    expect(toMinor(-1.005, 'USD')).toBe(-101);
    expect(toMinor(1e-7, 'USD')).toBe(0);
    expect(toMinor(999.5, 'JPY')).toBe(1000);
    expect(fromMinor(7378, 'USD')).toBe(73.78);
    expect(fromMinor(1000, 'JPY')).toBe(1000);
  });
});

describe('fmtMoneyExact', () => {
  it('shows every cent, and no decimals where the currency has none', () => {
    expect(fmtMoneyExact(1420, 'USD')).toBe('$1,420.00');
    expect(fmtMoneyExact(-3.5, 'EUR')).toBe('-€3.50');
    expect(fmtMoneyExact(1200, 'JPY')).toBe('¥1,200');
    expect(fmtMoneyExact(5, 'nope')).toBe('nope 5.00');
  });
});

describe('fmtRate', () => {
  it('says what one unit buys, with four decimals or four figures for a small one', () => {
    expect(fmtRate(1.085, 'USD')).toBe('$1.0850');
    expect(fmtRate(161.237, 'JPY')).toBe('¥161.2370');
    expect(fmtRate(0.0066312, 'USD')).toBe('$0.006631');
  });
});
