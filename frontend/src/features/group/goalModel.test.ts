import {describe, expect, it} from 'vitest';
import {dueChip, dueDayOf, dueDays, earlierResult, isEmojiIcon, weekProgress, withBox} from '@/features/group/goalModel';

describe('the week\'s progress', () => {
  it('counts boxes, not goals', () => {
    expect(weekProgress([{target: 4, boxes: [1, 2, 4]}, {target: 1, boxes: [1]}, {target: 5, boxes: [1, 2, 3]}])).toEqual({done: 7, total: 10});
    expect(weekProgress([])).toEqual({done: 0, total: 0});
  });
});

describe('ticking a box', () => {
  const goal = {boxes: [1, 3]};
  it('ticks and unticks one box, in order', () => {
    expect(withBox(goal, 2, true).boxes).toEqual([1, 2, 3]);
    expect(withBox(goal, 1, false).boxes).toEqual([3]);
    expect(goal.boxes).toEqual([1, 3]);
  });

  it('changes nothing the second time', () => {
    expect(withBox(goal, 3, true).boxes).toEqual([1, 3]);
    expect(withBox(goal, 2, false).boxes).toEqual([1, 3]);
  });
});

describe('due chip', () => {
  const today = '2026-12-09'; // a Wednesday
  it('names the day, turns amber on it, and stays quiet after', () => {
    expect(dueChip('2026-12-10', today, false)).toEqual({label: 'Due Thu', tone: 'neutral'});
    expect(dueChip('2026-12-09', today, false)).toEqual({label: 'Due today', tone: 'warning'});
    expect(dueChip('2026-12-08', today, false)).toEqual({label: 'Was due Tue', tone: 'quiet'});
  });

  it('shows nothing without a day or once the goal is done', () => {
    expect(dueChip(null, today, false)).toBeNull();
    expect(dueChip('2026-12-10', today, true)).toBeNull();
  });
});

describe('due days', () => {
  it('runs Monday to Sunday, marks today and what has passed', () => {
    const days = dueDays('2026-12-07', '2026-12-09');
    expect(days.map((d) => d.label)).toEqual(['Monday', 'Tuesday', 'Wednesday (today)', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    expect(days.map((d) => d.value)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(days.filter((d) => d.past).map((d) => d.value)).toEqual([1, 2]);
  });

  it('finds a date\'s weekday, in the weeks the clocks change too', () => {
    expect(dueDayOf('2026-12-07', '2026-12-07')).toBe(1);
    expect(dueDayOf('2027-03-08', '2027-03-14')).toBe(7); // clocks go forward that Sunday
    expect(dueDayOf('2026-10-26', '2026-11-01')).toBe(7); // and back that one
  });
});

describe('goals from before weekly goals', () => {
  const goal = {kind: 'HABIT' as const, unit: 'TIMES' as const, target: 4 as number | null, progress: 9, completed_at: null as string | null};
  it('says how they ended in the words they used', () => {
    expect(earlierResult(goal)).toBe('9 logged, 4 a week');
    expect(earlierResult({...goal, unit: 'MINUTES', target: 150, progress: 90})).toBe('90 min logged, 150 min a week');
    expect(earlierResult({...goal, kind: 'COUNT', unit: 'PAGES', target: 300, progress: 90})).toBe('90 of 300 pages');
    expect(earlierResult({...goal, kind: 'COUNT', unit: 'MILES', target: null, progress: 31})).toBe('3.1 mi so far');
    expect(earlierResult({...goal, kind: 'DONE', target: 1, completed_at: '2026-11-10'})).toBe('Done');
    expect(earlierResult({...goal, kind: 'DONE', target: 1})).toBe('Not done');
  });
});

describe('emoji icon', () => {
  it('takes emoji, including joined, toned and flag emoji', () => {
    for (const emoji of ['📚', '🏃‍♂️', '👍🏽', '❤️', '🇺🇸', '🙏']) expect(isEmojiIcon(emoji), emoji).toBe(true);
  });
  it('refuses words, numbers and symbols', () => {
    for (const text of ['ab', '7', '#', '📚 x', '<b>', '']) expect(isEmojiIcon(text), text).toBe(false);
  });
});
