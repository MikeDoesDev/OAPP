import {describe, expect, it} from 'vitest';
import {checkInTier} from './shared';
import {CALM, LIVE} from '@/lib/useLiveQuery';

const now = Date.parse('2026-12-08T18:00:00Z');
const minutes = (m: number) => new Date(now + m * 60_000).toISOString();
const event = (opensIn: number, closesIn: number, extra: {closed?: boolean; kind?: 'POINTS' | 'CALENDAR'} = {}) => ({
  opens_at: minutes(opensIn),
  closes_at: minutes(closesIn),
  closed: false,
  ...extra,
});

describe('checkInTier: how often officer views of events refresh', () => {
  it('is LIVE while a check-in window is open', () => {
    expect(checkInTier([event(-30, 60)], now)).toBe(LIVE);
  });

  it('turns LIVE up to two minutes before the window opens, so the switch is never late', () => {
    expect(checkInTier([event(2, 60)], now)).toBe(LIVE);
    expect(checkInTier([event(3, 60)], now)).toBe(CALM);
  });

  it('is CALM once the window has closed', () => {
    expect(checkInTier([event(-90, 0)], now)).toBe(CALM);
    expect(checkInTier([event(-90, -1)], now)).toBe(CALM);
  });

  it('is CALM when an officer closed check-in early', () => {
    expect(checkInTier([event(-30, 60, {closed: true})], now)).toBe(CALM);
  });

  it('is CALM for calendar-only events, which have no check-in', () => {
    expect(checkInTier([event(-30, 60, {kind: 'CALENDAR'})], now)).toBe(CALM);
  });

  it('is LIVE for a list when any one event is open, and CALM for an empty list', () => {
    expect(checkInTier([event(-300, -200), event(600, 700), event(-5, 5)], now)).toBe(LIVE);
    expect(checkInTier([event(-300, -200), event(600, 700)], now)).toBe(CALM);
    expect(checkInTier([], now)).toBe(CALM);
  });
});
