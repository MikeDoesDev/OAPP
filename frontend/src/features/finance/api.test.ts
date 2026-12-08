import {describe, expect, it} from 'vitest';
import {formatCents, parseDollars, payoutLabel, removedLabel} from '@/features/finance/api';

describe('money', () => {
  it('parses what people type without float errors', () => {
    expect(parseDollars('23.5')).toBe(2350);
    expect(parseDollars('$1,234.56')).toBe(123456);
    expect(parseDollars('0.29')).toBe(29);
    expect(parseDollars('12')).toBe(1200);
    expect(parseDollars('')).toBeNull();
    expect(parseDollars('1.234')).toBeNull();
    expect(parseDollars('abc')).toBeNull();
  });
  it('formats cents as dollars', () => {
    expect(formatCents(2350)).toBe('$23.50');
    expect(formatCents(123456)).toBe('$1,234.56');
  });
});

describe('reading a typed dollar amount', () => {
  it('accepts a comma between thousands', () => {
    expect(parseDollars('1,000')).toBe(100000);
    expect(parseDollars('4,999.99')).toBe(499999);
  });

  it('accepts a dollar sign and spaces around the amount', () => {
    expect(parseDollars(' $ 12.00 ')).toBe(1200);
  });

  it('reads one decimal as tens of cents', () => {
    expect(parseDollars('0.5')).toBe(50);
    expect(parseDollars('7.1')).toBe(710);
  });

  it('reads two decimals as exact cents', () => {
    expect(parseDollars('0.05')).toBe(5);
    expect(parseDollars('19.99')).toBe(1999);
  });

  it('avoids the float error in 0.1 + 0.2 style amounts', () => {
    expect(parseDollars('1.10')).toBe(110);
    expect(parseDollars('4.35')).toBe(435);
  });

  it('reads zero as zero cents, which the form then rejects', () => {
    expect(parseDollars('0')).toBe(0);
    expect(parseDollars('0.00')).toBe(0);
  });

  it('rejects negative amounts', () => {
    expect(parseDollars('-5')).toBeNull();
    expect(parseDollars('-0.50')).toBeNull();
    expect(parseDollars('$-12.00')).toBeNull();
  });

  it('rejects an amount with no dollars before the point or nothing after it', () => {
    expect(parseDollars('.50')).toBeNull();
    expect(parseDollars('12.')).toBeNull();
  });

  it('rejects more than one decimal point', () => {
    expect(parseDollars('1.2.3')).toBeNull();
  });

  it('parses an amount over the $5,000 limit so the server can say what the limit is', () => {
    expect(parseDollars('5,000.00')).toBe(500000);
    expect(parseDollars('5,000.01')).toBe(500001);
  });

  it('rejects amounts of ten million dollars or more outright', () => {
    expect(parseDollars('9,999,999.99')).toBe(999999999);
    expect(parseDollars('10,000,000')).toBeNull();
  });
});

describe('showing cents as dollars', () => {
  it('shows zero as $0.00', () => {
    expect(formatCents(0)).toBe('$0.00');
  });

  it('shows a few cents with a leading zero', () => {
    expect(formatCents(5)).toBe('$0.05');
  });

  it('shows the $5,000 limit with a comma', () => {
    expect(formatCents(500000)).toBe('$5,000.00');
  });

  it('shows a negative amount with a minus sign', () => {
    expect(formatCents(-2350)).toBe('-$23.50');
  });

  it('round-trips what people type', () => {
    for (const typed of ['$0.01', '$12.50', '$1,234.56', '$5,000.00']) expect(formatCents(parseDollars(typed)!)).toBe(typed);
  });
});

describe('payout details', () => {
  it('formats handles, and says plainly when the clean-up removed one', () => {
    expect(payoutLabel('VENMO', 'alex-member')).toBe('Venmo @alex-member');
    expect(payoutLabel('ZELLE', '9795550101')).toBe('Zelle (979) 555-0101');
    expect(payoutLabel('VENMO', null)).toBe('Venmo: Removed');
    expect(payoutLabel('ZELLE', null)).toBe('Zelle: Removed');
  });
  it('names how long a removed receipt was kept', () => {
    expect(removedLabel(365)).toBe('Receipt removed after 365 days');
    expect(removedLabel(0)).toBe('Receipt removed'); // officers set it back to "keep" since
  });
});
