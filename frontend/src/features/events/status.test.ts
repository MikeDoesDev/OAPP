import {describe, expect, it} from 'vitest';
import type {MemberEvent} from '@/features/events/api';
import {eventEnd, eventMeta, eventStart, isCalendarOnly, pointsText, windowDiffers} from '@/features/events/status';
import {timeOnly} from '@/lib/format';

/** A Service event worth 2 points, 6:30–8:30 PM Central on 15 November 2026, with check-in open for the whole event. */
function event(overrides: Partial<MemberEvent> = {}): MemberEvent {
  return {
    id: 'e1',
    title: 'Food bank shift',
    category: 'Service',
    points: 2,
    opens_at: '2026-11-16T00:30:00Z',
    closes_at: '2026-11-16T02:30:00Z',
    starts_at: '2026-11-16T00:30:00Z',
    ends_at: '2026-11-16T02:30:00Z',
    mandatory: false,
    kind: 'POINTS',
    all_day: false,
    location: null,
    status: 'UPCOMING',
    awarded_points: null,
    absence_status: null,
    absence_note: null,
    can_request_absence: false,
    ...overrides,
  };
}

/** Newer ICU versions put a narrow no-break space before "AM"/"PM"; compare the words, not the kind of space. */
const time = (iso: string) => timeOnly(iso).replace(/\s/g, ' ');

describe('when an event starts and ends', () => {
  it('uses the event times when the server sends them', () => {
    const e = event({opens_at: '2026-11-16T00:00:00Z', closes_at: '2026-11-16T03:00:00Z'});
    expect(eventStart(e)).toBe('2026-11-16T00:30:00Z');
    expect(eventEnd(e)).toBe('2026-11-16T02:30:00Z');
  });

  it('falls back to the check-in window for older responses without event times', () => {
    const e = event({starts_at: undefined, ends_at: undefined});
    expect(eventStart(e)).toBe(e.opens_at);
    expect(eventEnd(e)).toBe(e.closes_at);
  });
});

describe('whether check-in differs from the event times', () => {
  it('is false when check-in is open for exactly the event', () => {
    expect(windowDiffers(event())).toBe(false);
  });

  it('is false when the server sent no event times', () => {
    expect(windowDiffers(event({starts_at: undefined, ends_at: undefined}))).toBe(false);
  });

  it('is true when check-in opens before the event starts', () => {
    expect(windowDiffers(event({opens_at: '2026-11-16T00:15:00Z'}))).toBe(true);
  });

  it('is true when check-in closes after the event ends', () => {
    expect(windowDiffers(event({closes_at: '2026-11-16T03:00:00Z'}))).toBe(true);
  });

  it('compares moments, not how the timestamp is written', () => {
    expect(windowDiffers(event({opens_at: '2026-11-15T18:30:00-06:00', closes_at: '2026-11-16T02:30:00.000Z'}))).toBe(false);
  });
});

describe('calendar-only events', () => {
  it('are the CALENDAR kind', () => {
    expect(isCalendarOnly(event({kind: 'CALENDAR'}))).toBe(true);
  });

  it('do not include point events', () => {
    expect(isCalendarOnly(event({kind: 'POINTS'}))).toBe(false);
  });

  it('do not include older events that carry no kind', () => {
    expect(isCalendarOnly(event({kind: undefined}))).toBe(false);
  });
});

describe('what an event is worth', () => {
  it('says "0 points" for an event worth nothing', () => {
    expect(pointsText(event({category: 'Gladiator Dash', points: 0}))).toBe('0 points');
  });

  it('says "1 point" for an event worth one', () => {
    expect(pointsText(event({points: 1}))).toBe('1 point');
  });

  it('says "3 points" for an event worth several', () => {
    expect(pointsText(event({points: 3}))).toBe('3 points');
  });

  it('shows the points earned with a plus once the member attended', () => {
    expect(pointsText(event({status: 'ATTENDED', awarded_points: 2}))).toBe('+2 points');
  });

  it('says "+1 point" when one point was earned', () => {
    expect(pointsText(event({points: 1, status: 'ATTENDED', awarded_points: 1}))).toBe('+1 point');
  });

  it('shows the points earned for a late check-in with full credit', () => {
    expect(pointsText(event({status: 'LATE', awarded_points: 2}))).toBe('+2 points');
  });

  it('says "+0 points", not "+0 point", for a late check-in with no credit on a 1-point event', () => {
    expect(pointsText(event({points: 1, status: 'LATE', awarded_points: 0}))).toBe('+0 points');
  });

  it('matches the word to the points earned when they differ from what the event is worth', () => {
    expect(pointsText(event({points: 2, status: 'ATTENDED', awarded_points: 1}))).toBe('+1 point');
  });

  it('shows what the event is worth, without a plus, when attendance has no awarded points yet', () => {
    expect(pointsText(event({status: 'ATTENDED', awarded_points: null}))).toBe('2 points');
  });

  it('shows what the event is worth, without a plus, after an officer removed the credit', () => {
    expect(pointsText(event({status: 'CREDIT_REMOVED', awarded_points: 2}))).toBe('2 points');
  });

  it('shows what the event is worth for a missed event', () => {
    expect(pointsText(event({status: 'MISSED'}))).toBe('2 points');
  });
});

describe('the line under an event title', () => {
  it('shows time, type and points for a point event', () => {
    expect(eventMeta(event(), time)).toBe('6:30 PM · Service · 2 points');
  });

  it('shows the points earned once the member attended', () => {
    expect(eventMeta(event({status: 'ATTENDED', awarded_points: 2}), time)).toBe('6:30 PM · Service · +2 points');
  });

  it('uses the event start, not when check-in opens', () => {
    expect(eventMeta(event({opens_at: '2026-11-16T00:00:00Z'}), time)).toBe('6:30 PM · Service · 2 points');
  });

  it('shows only the type for types without points', () => {
    expect(eventMeta(event({category: 'Gladiator Dash', points: 0}), time)).toBe('6:30 PM · Gladiator Dash');
  });

  it('says "Attendance only" for a check-in event without a type', () => {
    expect(eventMeta(event({category: null, points: 0}), time)).toBe('6:30 PM · Attendance only');
  });

  it('says "All day" instead of a time for an all-day point event', () => {
    expect(eventMeta(event({all_day: true, points: 1}), time)).toBe('All day · Service · 1 point');
  });

  it('shows only the time for a calendar-only event', () => {
    expect(eventMeta(event({kind: 'CALENDAR', category: null, points: 0, status: 'HAPPENING'}), time)).toBe('6:30 PM');
  });

  it('shows only "All day" for an all-day calendar-only event', () => {
    expect(eventMeta(event({kind: 'CALENDAR', category: null, points: 0, all_day: true}), time)).toBe('All day');
  });
});
