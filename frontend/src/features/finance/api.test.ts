import {describe, expect, it} from 'vitest';
import {formatCents, parseDollars} from '@/features/finance/api';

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
