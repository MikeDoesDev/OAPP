import {describe, expect, it} from 'vitest';
import {challengeAmount, formatAmount} from './units';

describe('formatAmount', () => {
  it('groups thousands and keeps up to two decimals', () => {
    expect(formatAmount(120000)).toBe('120,000');
    expect(formatAmount(3.1)).toBe('3.1');
    expect(formatAmount(2.675)).toBe('2.68');
    expect(formatAmount(0)).toBe('0');
  });

  it('reads numbers sent as strings and treats nonsense as zero', () => {
    expect(formatAmount('40000' as unknown as number)).toBe('40,000');
    expect(formatAmount(Number.NaN)).toBe('0');
  });
});

describe('challengeAmount', () => {
  it('adds the short label', () => {
    expect(challengeAmount(12000, {format: 'count', unit: 'lb'})).toBe('12,000 lb');
    expect(challengeAmount(3.1, {format: 'distance', unit: 'miles'})).toBe('3.1 miles');
  });

  it('lets the number stand alone without a label', () => {
    expect(challengeAmount(12, {format: 'count', unit: ''})).toBe('12');
    expect(challengeAmount(12, {format: 'rounds', unit: null})).toBe('12');
  });

  it('counts days for daily challenges, one or many', () => {
    expect(challengeAmount(1, {format: 'daily', unit: 'days'})).toBe('1 day');
    expect(challengeAmount(4, {format: 'daily', unit: 'days'})).toBe('4 days');
  });

  it('never shows the stored "completion" unit', () => {
    expect(challengeAmount(1, {format: 'completion', unit: 'completion'})).toBe('1');
  });
});
