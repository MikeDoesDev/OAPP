import {describe, expect, it} from 'vitest';
import {calendarDay, dateOnly} from './format';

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
