import {describe, expect, it} from 'vitest';
import {formatAmount, formatNumber, formatProgress, formatSoFar, formatTally, fromStored, GOAL_UNITS, toStored, unitOf} from '@/lib/units';

describe('goal units', () => {
  it('writes each unit the way people say it', () => {
    expect(formatAmount(1, 'TIMES')).toBe('1 time');
    expect(formatAmount(3, 'TIMES')).toBe('3 times');
    expect(formatAmount(15, 'MINUTES')).toBe('15 min');
    expect(formatAmount(25, 'MILES')).toBe('2.5 mi');
    expect(formatAmount(10, 'MILES')).toBe('1 mi');
    expect(formatAmount(-5, 'MILES')).toBe('-0.5 mi');
    expect(formatAmount(1, 'PAGES')).toBe('1 page');
    expect(formatAmount(40, 'PAGES')).toBe('40 pages');
    expect(formatAmount(5000, 'MINUTES')).toBe('5,000 min');
  });

  it('keeps miles in tenths, like cents', () => {
    expect(toStored(3.1, 'MILES')).toBe(31);
    expect(toStored(2.55, 'MILES')).toBe(26); // the server only takes tenths
    expect(fromStored(31, 'MILES')).toBe(3.1);
    expect(toStored(15, 'MINUTES')).toBe(15);
    expect(formatNumber(1500.25)).toBe('1,500.3');
  });

  it('leaves "times" out where the count speaks for itself', () => {
    expect(formatProgress(90, 150, 'MINUTES')).toBe('90 of 150 min');
    expect(formatProgress(15, 30, 'MILES')).toBe('1.5 of 3 mi');
    expect(formatProgress(1, 3, 'TIMES')).toBe('1 of 3');
    expect(formatProgress(1, 1, 'PAGES')).toBe('1 of 1 page');
    expect(formatTally(12, 'TIMES')).toBe('12');
    expect(formatSoFar(40, 'PAGES')).toBe('40 pages so far');
    expect(formatSoFar(12, null)).toBe('12 so far');
  });

  it('treats goals from before units as Times, and steps by the spec', () => {
    expect(unitOf(undefined).unit).toBe('TIMES');
    expect(unitOf('SOMETHING_NEW').unit).toBe('TIMES');
    expect(GOAL_UNITS.map((u) => [u.unit, u.step, u.quick])).toEqual([
      ['TIMES', 1, 1],
      ['MINUTES', 5, 15],
      ['MILES', 0.5, 1],
      ['PAGES', 1, 10],
    ]);
  });
});
