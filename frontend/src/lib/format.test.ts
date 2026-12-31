import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  addDays,
  calendarDay,
  centralMidnight,
  dateOnly,
  datePart,
  dayKey,
  formatTime,
  longDay,
  mondayOf,
  monthLabel,
  relativeTime,
  shortDate,
  timeOnly,
  todayCentral,
  ZONE,
} from './format';

/* Every instant below is fixed and written in UTC, so the results don't depend on today's date or on the zone of the
   machine running the tests. `npm test` passes under TZ=UTC and TZ=America/Los_Angeles alike. */

/** Newer ICU versions put a narrow no-break space before "AM"/"PM"; compare the words, not the kind of space. */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('server dates', () => {
  it('reads plain dates and the timestamps Jackson 3 sends for database dates', () => {
    expect(calendarDay('2026-08-24')).toBe('Aug 24');
    expect(calendarDay('2026-08-24T05:00:00.000Z')).toBe('Aug 24'); // midnight Central
    expect(calendarDay('2026-08-24T00:00:00.000Z')).toBe('Aug 24'); // midnight UTC: no day-early shift
    expect(calendarDay('2026-12-13T06:00:00.000Z', {month: 'long', day: 'numeric', year: 'numeric'})).toBe('December 13, 2026');
  });

  it('never shows "Invalid Date"', () => {
    expect(calendarDay('')).toBe('');
    expect(calendarDay('soon')).toBe('');
  });

  it('gives date inputs a plain date', () => {
    expect(dateOnly('2026-08-24T05:00:00.000Z')).toBe('2026-08-24');
    expect(dateOnly('2026-08-24')).toBe('2026-08-24');
    expect(dateOnly(null)).toBe('');
    expect(dateOnly(undefined)).toBe('');
  });
});

describe('the zone every screen uses', () => {
  it('is Central Time', () => {
    expect(ZONE).toBe('America/Chicago');
  });
});

describe('formatting a moment in Central Time', () => {
  it('shows date and time together', () => {
    expect(plain(formatTime('2026-11-16T00:30:00Z'))).toBe('Nov 15, 2026, 6:30 PM');
  });

  it('shows the time on its own', () => {
    expect(plain(timeOnly('2026-11-16T00:30:00Z'))).toBe('6:30 PM');
  });

  it('shows a short date', () => {
    expect(shortDate('2026-11-16T00:30:00Z')).toBe('Nov 15');
  });

  it('shows the weekday and full month for a long day', () => {
    expect(longDay('2026-11-15T18:00:00Z')).toBe('Sunday, November 15');
  });

  it('shows one part of a date', () => {
    expect(datePart('2026-11-16T00:30:00Z', {month: 'short'})).toBe('Nov');
    expect(datePart('2026-11-16T00:30:00Z', {weekday: 'short'})).toBe('Sun');
  });

  it('shows a month heading with the year', () => {
    expect(monthLabel('2026-11-15T18:00:00Z')).toBe('November 2026');
  });

  it('puts an early-morning UTC moment on the previous Central month', () => {
    expect(monthLabel('2026-12-01T03:00:00Z')).toBe('November 2026');
  });

  it('renders a missing or malformed timestamp as nothing instead of crashing', () => {
    for (const bad of ['', 'not a date', '2026-13-45T99:00:00Z']) {
      expect(formatTime(bad)).toBe('');
      expect(timeOnly(bad)).toBe('');
      expect(shortDate(bad)).toBe('');
      expect(longDay(bad)).toBe('');
      expect(monthLabel(bad)).toBe('');
      expect(datePart(bad, {month: 'short'})).toBe('');
      expect(dayKey(bad)).toBe('');
    }
  });
});

describe('the Central calendar day of a moment', () => {
  it('is still the previous day one second before Central midnight in winter (UTC-6)', () => {
    expect(dayKey('2026-11-16T05:59:59Z')).toBe('2026-11-15');
  });

  it('turns over exactly at Central midnight in winter', () => {
    expect(dayKey('2026-11-16T06:00:00Z')).toBe('2026-11-16');
  });

  it('is still the previous day one second before Central midnight in summer (UTC-5)', () => {
    expect(dayKey('2026-07-04T04:59:59Z')).toBe('2026-07-03');
  });

  it('turns over exactly at Central midnight in summer', () => {
    expect(dayKey('2026-07-04T05:00:00Z')).toBe('2026-07-04');
  });

  it('crosses the year at Central midnight, not UTC midnight', () => {
    expect(dayKey('2027-01-01T03:00:00Z')).toBe('2026-12-31');
    expect(dayKey('2027-01-01T06:00:00Z')).toBe('2027-01-01');
  });
});

describe('daylight saving time in Central Time', () => {
  it('jumps from 1:59 AM to 3:00 AM when clocks spring forward (8 March 2026)', () => {
    expect(plain(timeOnly('2026-03-08T07:59:00Z'))).toBe('1:59 AM');
    expect(plain(timeOnly('2026-03-08T08:00:00Z'))).toBe('3:00 AM');
  });

  it('keeps an evening event at its local time on either side of spring forward', () => {
    expect(plain(timeOnly('2026-03-07T00:30:00Z'))).toBe('6:30 PM'); // Friday 6 March, CST
    expect(plain(timeOnly('2026-03-09T23:30:00Z'))).toBe('6:30 PM'); // Monday 9 March, CDT
  });

  it('shows 1:30 AM twice when clocks fall back (1 November 2026)', () => {
    expect(plain(timeOnly('2026-11-01T06:30:00Z'))).toBe('1:30 AM'); // CDT
    expect(plain(timeOnly('2026-11-01T07:30:00Z'))).toBe('1:30 AM'); // CST, one hour later
    expect(dayKey('2026-11-01T07:30:00Z')).toBe('2026-11-01');
  });

  it('keeps an evening event at its local time on either side of fall back', () => {
    expect(plain(timeOnly('2026-10-30T23:30:00Z'))).toBe('6:30 PM'); // Friday 30 October, CDT
    expect(plain(timeOnly('2026-11-03T00:30:00Z'))).toBe('6:30 PM'); // Monday 2 November, CST
  });
});

describe('Central midnight at the start of a day', () => {
  it('is 06:00 UTC in winter', () => {
    expect(centralMidnight('2026-11-15')).toBe('2026-11-15T06:00:00.000Z');
  });

  it('is 05:00 UTC in summer', () => {
    expect(centralMidnight('2026-07-04')).toBe('2026-07-04T05:00:00.000Z');
  });

  it('is still 06:00 UTC on the day clocks spring forward, since the change comes at 2 AM', () => {
    expect(centralMidnight('2026-03-08')).toBe('2026-03-08T06:00:00.000Z');
    expect(centralMidnight('2026-03-09')).toBe('2026-03-09T05:00:00.000Z');
  });

  it('is still 05:00 UTC on the day clocks fall back, since the change comes at 2 AM', () => {
    expect(centralMidnight('2026-11-01')).toBe('2026-11-01T05:00:00.000Z');
    expect(centralMidnight('2026-11-02')).toBe('2026-11-02T06:00:00.000Z');
  });

  it('round-trips to the same Central day', () => {
    for (const day of ['2026-01-01', '2026-03-08', '2026-06-30', '2026-11-01', '2026-12-31']) {
      expect(dayKey(centralMidnight(day))).toBe(day);
    }
  });
});

describe('moving a calendar day', () => {
  it('moves forward within a month', () => {
    expect(addDays('2026-11-15', 3)).toBe('2026-11-18');
  });

  it('crosses the end of a month', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
  });

  it('crosses the end of a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('moves backward across the start of a year', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('lands on 29 February in a leap year and skips it otherwise', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('is not thrown off by the days clocks change', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });

  it('leaves the day alone when moved by zero', () => {
    expect(addDays('2026-11-15', 0)).toBe('2026-11-15');
  });

  it('moves by a whole week across a month end', () => {
    expect(addDays('2026-08-28', 7)).toBe('2026-09-04');
  });
});

describe('the date part of a server date', () => {
  it('rejects anything that is not a date', () => {
    expect(dateOnly('')).toBe('');
    expect(dateOnly('soon')).toBe('');
    expect(dateOnly('12/13/2026')).toBe('');
  });
});

describe('a plain calendar date for display', () => {
  it('shows the server timestamp of a date without a day-early shift in December', () => {
    expect(calendarDay('2026-12-01T06:00:00.000Z')).toBe('Dec 1');
  });

  it('shows nothing for a date without two-digit month and day', () => {
    expect(calendarDay('2026-1-5')).toBe('');
  });
});

describe('today in Central Time', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is still yesterday late in the Central evening even when UTC has moved on', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-16T05:30:00Z')); // 11:30 PM on 15 November in Central Time
    expect(todayCentral()).toBe('2026-11-15');
  });

  it('turns over at Central midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-16T06:00:00Z'));
    expect(todayCentral()).toBe('2026-11-16');
  });
});

describe('relative time ("3 days ago")', () => {
  const now = Date.parse('2026-11-15T18:00:00Z');
  const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();

  it('says "just now" for anything under a minute, either way', () => {
    expect(relativeTime(at(0), now)).toBe('just now');
    expect(relativeTime(at(59), now)).toBe('just now');
    expect(relativeTime(at(-59), now)).toBe('just now');
  });

  it('switches to minutes at exactly one minute', () => {
    expect(relativeTime(at(60), now)).toBe('in 1 minute');
    expect(relativeTime(at(-60), now)).toBe('1 minute ago');
  });

  it('stays in minutes up to just under an hour', () => {
    expect(relativeTime(at(-59 * 60), now)).toBe('59 minutes ago');
  });

  it('switches to hours at exactly one hour', () => {
    expect(relativeTime(at(-3600), now)).toBe('1 hour ago');
    expect(relativeTime(at(3 * 3600), now)).toBe('in 3 hours');
  });

  it('says yesterday and tomorrow at exactly one day', () => {
    expect(relativeTime(at(-86400), now)).toBe('yesterday');
    expect(relativeTime(at(86400), now)).toBe('tomorrow');
  });

  it('counts days up to just under a week', () => {
    expect(relativeTime(at(-3 * 86400), now)).toBe('3 days ago');
    expect(relativeTime(at(-6 * 86400), now)).toBe('6 days ago');
  });

  it('switches to weeks at exactly seven days', () => {
    expect(relativeTime(at(-7 * 86400), now)).toBe('last week');
    expect(relativeTime(at(-14 * 86400), now)).toBe('2 weeks ago');
  });

  it('switches to months at thirty days', () => {
    expect(relativeTime(at(-30 * 86400), now)).toBe('last month');
    expect(relativeTime(at(-90 * 86400), now)).toBe('3 months ago');
  });

  it('switches to years at 365 days', () => {
    expect(relativeTime(at(-365 * 86400), now)).toBe('last year');
    expect(relativeTime(at(2 * 365 * 86400), now)).toBe('in 2 years');
  });

  it('measures from the current time when no "now" is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      expect(relativeTime(at(-2 * 3600))).toBe('2 hours ago');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads a malformed timestamp as "just now" rather than crashing', () => {
    expect(relativeTime('not a date', now)).toBe('just now');
  });
});

describe('mondayOf', () => {
  it('goes back to Monday, and Sunday ends the week', () => {
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(mondayOf('2026-11-01')).toBe('2026-10-26'); // the day the clocks go back
    expect(mondayOf('2027-03-14')).toBe('2027-03-08'); // and forward
  });
});
