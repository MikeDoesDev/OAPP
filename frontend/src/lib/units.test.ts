import {describe, expect, it} from 'vitest';
import {challengeAmount, formatAmount, formatProgress, formatSoFar, formatTally} from './units';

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

describe('goal units, from before goals were weekly boxes', () => {
  it('writes each unit the way people say it', () => {
    expect(formatTally(15, 'MINUTES')).toBe('15 min');
    expect(formatTally(25, 'MILES')).toBe('2.5 mi'); // miles are kept in tenths, like cents
    expect(formatTally(15005, 'MILES')).toBe('1,500.5 mi');
    expect(formatTally(-5, 'MILES')).toBe('-0.5 mi');
    expect(formatTally(1, 'PAGES')).toBe('1 page');
    expect(formatTally(40, 'PAGES')).toBe('40 pages');
  });

  it('leaves "times" out where the count speaks for itself', () => {
    expect(formatProgress(90, 150, 'MINUTES')).toBe('90 of 150 min');
    expect(formatProgress(15, 30, 'MILES')).toBe('1.5 of 3 mi');
    expect(formatProgress(1, 3, 'TIMES')).toBe('1 of 3');
    expect(formatProgress(1, 1, 'PAGES')).toBe('1 of 1 page');
    expect(formatTally(12, 'TIMES')).toBe('12');
    expect(formatSoFar(40, 'PAGES')).toBe('40 pages so far');
  });

  it('treats goals from before units, and unknown units, as Times', () => {
    expect(formatSoFar(12, null)).toBe('12 so far');
    expect(formatTally(3, 'SOMETHING_NEW')).toBe('3');
  });
});
