import {describe, expect, it} from 'vitest';
import type {BuddyEvent, BuddyView} from '@/features/buddies/api';
import {buddyAlerts, buddyNext, stillNeeded} from '@/features/buddies/buddy';
import type {PaceStatus, Standing} from '@/features/progress/Pace';

const NOW = Date.parse('2026-12-09T18:00:00Z');
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();

function standing(earned: number, required: number, status: PaceStatus): Standing {
  return {earned, required, remaining: Math.max(0, required - earned),
    pace: {status, expectedByToday: 0, perWeekToCatchUp: 0, daysLeft: 20, dueOn: '2026-12-12'}};
}

function event(id: string, hours: number, category = 'Service', extra: Partial<BuddyEvent> = {}): BuddyEvent {
  return {id, title: id, category, points: 2, opens_at: at(hours), closes_at: at(hours + 1), mandatory: false, status: 'UPCOMING', ...extra};
}

function view(extra: Partial<BuddyView> = {}): BuddyView {
  return {
    member: {id: 'b', display_name: 'Ben Bold', has_photo: false, photo_revision: null},
    categories: {Service: standing(4, 6, 'ON_TRACK'), Brotherhood: standing(3, 3, 'COMPLETE'), Leadership: standing(2, 4, 'ON_TRACK')},
    attendancePercent: 80, alertPercent: 40, nextEvents: [], ...extra,
  };
}

describe('when a buddy card turns amber', () => {
  it('stays calm when they are on pace and attending', () => {
    expect(buddyAlerts(view())).toEqual([]);
  });

  it('names each category they are behind in', () => {
    const v = view({categories: {Service: standing(1, 6, 'BEHIND'), Leadership: standing(0, 4, 'AT_RISK')}});
    expect(buddyAlerts(v)).toEqual(['A little behind on Service', 'At risk on Leadership']);
  });

  it('flags attendance under the line, but not at it, and not before any event', () => {
    expect(buddyAlerts(view({attendancePercent: 39}))).toEqual(['Attendance 39%, under 40%']);
    expect(buddyAlerts(view({attendancePercent: 40}))).toEqual([]);
    expect(buddyAlerts(view({attendancePercent: null}))).toEqual([]);
  });

  it('ignores pace in a category they have finished', () => {
    expect(buddyAlerts(view({categories: {Service: {...standing(6, 6, 'BEHIND')}}}))).toEqual([]);
  });
});

describe("a buddy's next events", () => {
  it('lists the categories they still need', () => {
    expect(stillNeeded(view())).toEqual(['Service', 'Leadership']);
  });

  it('shows the soonest events in what they still need, open check-ins first, at most two', () => {
    const v = view({nextEvents: [event('later', 30), event('sooner', 3, 'Leadership'), event('open', 1, 'Service', {status: 'OPEN'}), event('done', 2, 'Brotherhood')]});
    expect(buddyNext(v, NOW).map((e) => e.id)).toEqual(['open', 'sooner']);
  });

  it('drops events that have ended since the card loaded', () => {
    expect(buddyNext(view({nextEvents: [event('past', -5), event('soon', 2)]}), NOW).map((e) => e.id)).toEqual(['soon']);
  });
});
