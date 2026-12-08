import {describe, expect, it} from 'vitest';
import {paceLabel, shortDay, type PaceStatus} from '@/features/progress/Pace';

describe('the pace label officers and members see', () => {
  const cases: Array<[PaceStatus, string]> = [
    ['COMPLETE', 'Complete'],
    ['ON_TRACK', 'On track'],
    ['BEHIND', 'A little behind'],
    ['AT_RISK', 'At risk'],
    ['NOT_STARTED', 'Not started'],
    ['ENDED_SHORT', 'Semester ended'],
  ];
  for (const [status, label] of cases) {
    it(`reads "${label}" for ${status}`, () => {
      expect(paceLabel(status)).toBe(label);
    });
  }

  it('is empty when the semester has no dates to pace against', () => {
    expect(paceLabel('NO_DATES')).toBe('');
  });

  it('is empty when there is no pace at all', () => {
    expect(paceLabel(undefined)).toBe('');
  });
});

describe('a short calendar day ("Dec 13")', () => {
  it('shows month and day', () => {
    expect(shortDay('2026-12-13')).toBe('Dec 13');
  });

  it('does not shift the first of a month back a day, whatever the machine zone', () => {
    expect(shortDay('2026-12-01')).toBe('Dec 1');
  });

  it('shows New Year\'s Day', () => {
    expect(shortDay('2027-01-01')).toBe('Jan 1');
  });

  it('shows a leap day', () => {
    expect(shortDay('2028-02-29')).toBe('Feb 29');
  });

  it('shows the day clocks change as the plain date', () => {
    expect(shortDay('2026-03-08')).toBe('Mar 8');
    expect(shortDay('2026-11-01')).toBe('Nov 1');
  });
});
