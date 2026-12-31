import {describe, expect, it} from 'vitest';
import type {FeedItem} from '@/features/group/api';
import {activityText, foldComments} from '@/features/group/feedModel';

const item = (id: string, kind: FeedItem['kind'], goal: string, at: string): FeedItem => ({
  id, kind, goal_id: goal, created_at: at, body: null, delta: null, member_id: 'm', display_name: 'Alex', has_photo: false,
  goal_title: goal, goal_kind: 'COUNT', goal_target: 3, goal_progress: 1, cheers: 0, cheered: false,
});
const ids = (entries: ReturnType<typeof foldComments>) => entries.map((e) => [e.item.id, e.comments.map((c) => c.id)]);

describe('foldComments', () => {
  it('folds comments under the newest update about the same goal, oldest comment first', () => {
    const feed = [
      item('c2', 'COMMENT', 'g1', '2026-12-05'),
      item('u2', 'PROGRESS', 'g1', '2026-12-04'),
      item('c1', 'COMMENT', 'g1', '2026-12-03'),
      item('u1', 'CREATED', 'g1', '2026-12-01'),
    ];
    expect(ids(foldComments(feed))).toEqual([['u2', ['c1', 'c2']], ['u1', []]]);
  });

  it('keeps updates without comments as they are, in order', () => {
    const feed = [item('a', 'PROGRESS', 'g1', '2026-12-03'), item('b', 'COMPLETED', 'g2', '2026-12-02')];
    expect(ids(foldComments(feed))).toEqual([['a', []], ['b', []]]);
  });

  it('groups comments on a goal with no update in the feed at the newest comment', () => {
    const feed = [
      item('u1', 'PROGRESS', 'g1', '2026-12-06'),
      item('c2', 'COMMENT', 'g2', '2026-12-05'),
      item('u0', 'PROGRESS', 'g1', '2026-12-04'),
      item('c1', 'COMMENT', 'g2', '2026-12-01'),
    ];
    expect(ids(foldComments(feed))).toEqual([['u1', []], ['c2', ['c1', 'c2']], ['u0', []]]);
  });

  it('puts a lone thread last when it is the oldest', () => {
    const feed = [item('u1', 'PROGRESS', 'g1', '2026-12-06'), item('c1', 'COMMENT', 'g2', '2026-12-01')];
    expect(ids(foldComments(feed))).toEqual([['u1', []], ['c1', ['c1']]]);
  });

  it('is empty for an empty feed', () => {
    expect(foldComments([])).toEqual([]);
  });
});

describe('activityText', () => {
  const update = (extra: Partial<FeedItem>) => activityText({...item('u', 'PROGRESS', 'Work out', '2026-12-04'), ...extra});
  it('says a box was checked off, and still reads what was logged before weekly goals', () => {
    expect(update({ticked: true, goal_kind: 'HABIT', delta: 1})).toBe('checked off');
    expect(update({goal_kind: 'HABIT', delta: 31, goal_unit: 'MILES'})).toBe('logged 3.1 mi on');
    expect(update({goal_kind: 'COUNT', delta: -2})).toBe('corrected progress (-2) on');
    expect(update({goal_kind: 'DONE', delta: 1})).toBe('finished');
    expect(update({kind: 'COMPLETED'})).toBe('completed');
  });
});
