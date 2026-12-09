import {describe, expect, it} from 'vitest';
import type {GdStatus} from '@/features/progress/api';
import {gdSummary, gdTracks, trackDots} from '@/features/progress/gdTracks';

const gd = (over: Partial<GdStatus> = {}): GdStatus => ({
  calls: 3, callsRequired: 5, blitz: true, activitiesDone: 1, activitiesRequired: 3, complete: false,
  activities: [], legacyActivities: [], ...over,
});

const dots = (status: GdStatus) => Object.fromEntries(gdTracks(status).map((t) => [t.key, trackDots(t)]));

describe('Gladiator Dash tracks on the scoreboard', () => {
  it("draws today's counts: 5 call dots, one Blitz bar, 3 activity dots", () => {
    expect(dots(gd())).toEqual({
      calls: [true, true, true, false, false],
      blitz: [true],
      activities: [true, false, false],
    });
  });

  for (const [calls, activities] of [[1, 1], [4, 2], [8, 6], [12, 10]]) {
    it(`draws whatever the server requires: ${calls} calls and ${activities} activities`, () => {
      const t = dots(gd({calls: 0, callsRequired: calls, activitiesDone: activities, activitiesRequired: activities, blitz: false}));
      expect(t.calls).toEqual(Array(calls).fill(false));
      expect(t.activities).toEqual(Array(activities).fill(true));
      expect(t.blitz).toEqual([false]);
    });
  }

  it('never fills more dots than are required', () => {
    expect(dots(gd({calls: 7})).calls).toEqual([true, true, true, true, true]);
  });

  it('leaves out a part the officers set to zero', () => {
    expect(gdTracks(gd({callsRequired: 0})).map((t) => t.key)).toEqual(['blitz', 'activities']);
  });
});

describe('what a screen reader hears', () => {
  it('reads every part in one line', () => {
    expect(gdSummary(gd())).toBe('Gladiator Dash: calls 3 of 5, Sponsorship Blitz done, activities 1 of 3');
  });

  it('says when the Blitz is still to do, and caps counts at what is required', () => {
    expect(gdSummary(gd({blitz: false, calls: 6}))).toBe('Gladiator Dash: calls 5 of 5, Sponsorship Blitz not done yet, activities 1 of 3');
  });
});
