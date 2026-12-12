import {describe, expect, it} from 'vitest';
import {dayGroup, groupByDay, shortWhen} from './when';

// Noon on Saturday 12 December 2026 in Central Time (UTC-6).
const now = Date.parse('2026-12-12T18:00:00Z');

describe('the short time on a notification', () => {
  it('says Now within the first minute', () => {
    expect(shortWhen('2026-12-12T17:59:30Z', now)).toBe('Now');
  });

  it('counts minutes within the hour', () => {
    expect(shortWhen('2026-12-12T17:58:00Z', now)).toBe('2 min');
    expect(shortWhen('2026-12-12T17:00:01Z', now)).toBe('59 min');
  });

  it('counts whole hours for the rest of today', () => {
    expect(shortWhen('2026-12-12T17:00:00Z', now)).toBe('1 h');
    expect(shortWhen('2026-12-12T06:00:00Z', now)).toBe('12 h'); // Central midnight
  });

  it('says Yesterday for the day before in Central Time, even when UTC calls it today', () => {
    expect(shortWhen('2026-12-12T05:59:59Z', now)).toBe('Yesterday'); // 11:59 PM on 11 December, Central
    expect(shortWhen('2026-12-11T06:00:00Z', now)).toBe('Yesterday');
  });

  it('shows the date before that, with the year only when it differs', () => {
    expect(shortWhen('2026-12-11T05:59:59Z', now)).toBe('Dec 10');
    expect(shortWhen('2025-12-30T18:00:00Z', now)).toBe('Dec 30, 2025');
  });

  it('looks ahead for upcoming mandatory events', () => {
    expect(shortWhen('2026-12-12T18:00:20Z', now)).toBe('Now');
    expect(shortWhen('2026-12-12T18:30:00Z', now)).toBe('In 30 min');
    expect(shortWhen('2026-12-12T21:00:00Z', now)).toBe('In 3 h');
    expect(shortWhen('2026-12-13T15:00:00Z', now)).toBe('Tomorrow');
    expect(shortWhen('2026-12-17T00:30:00Z', now)).toBe('Dec 16');
  });

  it('is empty for a missing or malformed time instead of crashing', () => {
    expect(shortWhen('', now)).toBe('');
    expect(shortWhen('not a date', now)).toBe('');
  });

  it('turns over at Central midnight in summer too (UTC-5)', () => {
    const summer = Date.parse('2026-07-01T17:00:00Z'); // noon CDT
    expect(shortWhen('2026-07-01T05:00:00Z', summer)).toBe('12 h');
    expect(shortWhen('2026-07-01T04:59:59Z', summer)).toBe('Yesterday');
  });
});

describe('the heading a notification sits under', () => {
  it('uses Central calendar days', () => {
    expect(dayGroup('2026-12-13T15:00:00Z', now)).toBe('upcoming');
    expect(dayGroup('2026-12-12T06:00:00Z', now)).toBe('today');
    expect(dayGroup('2026-12-12T05:59:59Z', now)).toBe('yesterday');
    expect(dayGroup('2026-12-11T05:59:59Z', now)).toBe('earlier');
  });

  it('puts a malformed time under Earlier', () => {
    expect(dayGroup('', now)).toBe('earlier');
  });
});

describe('grouping notifications by day', () => {
  const at = (key: string, occurredAt: string) => ({key, occurredAt});

  it('orders the headings Coming up, Today, Yesterday, Earlier and keeps the order inside each', () => {
    const items = [
      at('event', '2026-12-14T00:00:00Z'),
      at('today-late', '2026-12-12T17:00:00Z'),
      at('today-early', '2026-12-12T07:00:00Z'),
      at('old', '2026-11-01T18:00:00Z'),
      at('yesterday', '2026-12-11T18:00:00Z'),
    ];
    expect(groupByDay(items, now).map(({group, items}) => [group, items.map((i) => i.key)])).toEqual([
      ['upcoming', ['event']],
      ['today', ['today-late', 'today-early']],
      ['yesterday', ['yesterday']],
      ['earlier', ['old']],
    ]);
  });

  it('leaves out empty headings', () => {
    expect(groupByDay([at('old', '2026-11-01T18:00:00Z')], now).map(({group}) => group)).toEqual(['earlier']);
    expect(groupByDay([], now)).toEqual([]);
  });
});
