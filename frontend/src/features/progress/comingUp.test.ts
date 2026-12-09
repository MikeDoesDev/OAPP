import {describe, expect, it} from 'vitest';
import type {MemberEvent} from '@/features/events/api';
import {comingUp, eventsAhead, nextChangeAt, pointsLabel} from '@/features/progress/comingUp';

const NOW = Date.parse('2026-12-09T18:00:00Z');
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();

/** A two-point Service event starting `hours` from now and lasting an hour, check-in for the same hour. */
function event(id: string, hours: number, extra: Partial<MemberEvent> = {}): MemberEvent {
  return {
    id, title: id, category: 'Service', points: 2, opens_at: at(hours), closes_at: at(hours + 1), mandatory: false, location: null,
    status: 'UPCOMING', awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
  };
}

const ids = (events: MemberEvent[]) => events.map((e) => e.id);

describe('which events come up next', () => {
  it('leaves out events that have ended and cancelled ones', () => {
    const events = [event('past', -5), event('cancelled', 2, {status: 'CANCELLED'}), event('soon', 2)];
    expect(ids(eventsAhead(events, NOW))).toEqual(['soon']);
  });

  it('keeps an event that is under way until it ends', () => {
    expect(ids(eventsAhead([event('now', -0.5, {status: 'HAPPENING', kind: 'CALENDAR'})], NOW))).toEqual(['now']);
  });

  it('keeps an open check-in even after the event itself has ended', () => {
    const lateWindow = event('open', -3, {status: 'OPEN', starts_at: at(-3), ends_at: at(-2), closes_at: at(1)});
    expect(ids(eventsAhead([lateWindow], NOW))).toEqual(['open']);
  });

  it('puts open check-ins first, then orders by start time', () => {
    const events = [event('later', 30), event('sooner', 3), event('open', 1, {status: 'OPEN'})];
    expect(ids(eventsAhead(events, NOW))).toEqual(['open', 'sooner', 'later']);
  });

  it('orders by when the event starts, not when check-in opens', () => {
    const early = event('early check-in', 0.5, {starts_at: at(5)});
    expect(ids(eventsAhead([early, event('plain', 2)], NOW))).toEqual(['plain', 'early check-in']);
  });

  it('shows three at most', () => {
    const events = [1, 2, 3, 4, 5].map((h) => event('e' + h, h));
    expect(ids(comingUp(events, [], NOW).next)).toEqual(['e1', 'e2', 'e3']);
  });

  it('is empty when the calendar has nothing left', () => {
    expect(comingUp([event('past', -5)], ['Service'], NOW)).toEqual({next: [], hint: null});
  });
});

describe('the points label', () => {
  it('names the points and category', () => {
    expect(pointsLabel(event('food bank', 1, {points: 2, category: 'Service'}))).toBe('+2 Service');
  });

  it('is empty for events without points', () => {
    expect(pointsLabel(event('meeting', 1, {category: null, points: 0, mandatory: true}))).toBeNull();
    expect(pointsLabel(event('dash', 1, {category: 'Gladiator Dash', points: 0}))).toBeNull();
    expect(pointsLabel(event('formal', 1, {category: 'Brotherhood', points: 0}))).toBeNull();
    expect(pointsLabel(event('calendar', 1, {category: null, points: 0, kind: 'CALENDAR'}))).toBeNull();
  });
});

describe('the needed-points hint', () => {
  const meetings = [1, 2, 3].map((h) => event('meeting ' + h, h, {category: null, points: 0, mandatory: true}));

  it('points to the next event in a needed category when none of the three earns one', () => {
    const foodBank = event('Food bank', 48);
    const {hint} = comingUp([...meetings, event('Brotherhood night', 24, {category: 'Brotherhood'}), foodBank], ['Service'], NOW);
    expect(hint).toEqual({category: 'Service', event: foodBank});
  });

  it('picks the earliest of several needed categories', () => {
    const {hint} = comingUp([...meetings, event('Workshop', 24, {category: 'Leadership'}), event('Food bank', 48)], ['Service', 'Leadership'], NOW);
    expect(hint?.category).toBe('Leadership');
  });

  it('stays hidden when one of the three already earns a needed category', () => {
    const events = [meetings[0], meetings[1], event('Food bank', 3.5), event('Another', 48)];
    expect(comingUp(events, ['Service'], NOW).hint).toBeNull();
  });

  it('stays hidden when every requirement is met', () => {
    expect(comingUp([...meetings, event('Food bank', 48)], [], NOW).hint).toBeNull();
  });

  it('stays hidden when no later event earns a needed category', () => {
    expect(comingUp([...meetings, event('Workshop', 48, {category: 'Leadership'})], ['Service'], NOW).hint).toBeNull();
  });
});

describe('when the card looks again', () => {
  it('is the soonest end or check-in opening among the shown events', () => {
    expect(nextChangeAt([event('now', -0.5, {status: 'OPEN'}), event('soon', 2)], NOW)).toBe(NOW + 0.5 * HOUR);
    expect(nextChangeAt([event('soon', 2)], NOW)).toBe(NOW + 2 * HOUR);
  });

  it('is null when nothing is shown', () => {
    expect(nextChangeAt([], NOW)).toBeNull();
  });
});
