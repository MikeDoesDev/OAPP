import {describe, expect, it} from 'vitest';
import {dueChip, goalFraction, goalProgressText, isEmojiIcon, quickLog, weekBreakdown} from '@/features/group/goalModel';

const goal = {kind: 'HABIT' as const, unit: 'TIMES' as const, target: 3, progress: 9, week_progress: 1, completed_at: null};

describe('weekly breakdown', () => {
  it('draws a small Times habit as one box per time, from the target in force', () => {
    expect(weekBreakdown(0, 3, 'TIMES')).toEqual({kind: 'boxes', filled: 0, total: 3});
    expect(weekBreakdown(1, 3, 'TIMES')).toEqual({kind: 'boxes', filled: 1, total: 3});
    expect(weekBreakdown(5, 3, 'TIMES')).toEqual({kind: 'boxes', filled: 3, total: 3}); // past the target: all ticked
    expect(weekBreakdown(-1, 3, 'TIMES')).toEqual({kind: 'boxes', filled: 0, total: 3});
    expect(weekBreakdown(2, 7, undefined)).toEqual({kind: 'boxes', filled: 2, total: 7});
  });

  it('uses a bar for larger targets and other units', () => {
    expect(weekBreakdown(4, 8, 'TIMES')).toEqual({kind: 'bar', fraction: 0.5});
    expect(weekBreakdown(90, 150, 'MINUTES')).toEqual({kind: 'bar', fraction: 0.6});
    expect(weekBreakdown(3, 3, 'PAGES')).toEqual({kind: 'bar', fraction: 1});
    expect(weekBreakdown(400, 100, 'MILES')).toEqual({kind: 'bar', fraction: 1});
  });
});

describe('goal progress', () => {
  it('reads the way people say it, in the goal\'s unit', () => {
    expect(goalProgressText(goal)).toBe('1 of 3 this week');
    expect(goalProgressText({...goal, unit: 'MINUTES', target: 150, week_progress: 90})).toBe('90 of 150 min this week');
    expect(goalProgressText({...goal, kind: 'COUNT', unit: 'MILES', target: 262, progress: 31})).toBe('3.1 of 26.2 mi');
    expect(goalProgressText({...goal, kind: 'COUNT', unit: 'PAGES', target: null, progress: 40})).toBe('40 pages so far');
    expect(goalProgressText({...goal, kind: 'DONE', completed_at: '2026-11-10'})).toBe('Done');
    expect(goalFraction({...goal, kind: 'COUNT', unit: 'MILES', target: 262, progress: 131})).toBe(0.5);
  });

  it('logs the right amount in one tap', () => {
    expect(quickLog('TIMES')).toEqual({amount: 1, label: '+1 time'});
    expect(quickLog('MINUTES')).toEqual({amount: 15, label: '+15 min'});
    expect(quickLog('MILES')).toEqual({amount: 10, label: '+1 mi'});
    expect(quickLog('PAGES')).toEqual({amount: 10, label: '+10 pages'});
  });
});

describe('due chip', () => {
  const today = '2026-12-09'; // a Wednesday
  it('names the day this week and the date further out', () => {
    expect(dueChip('2026-12-10', today)).toEqual({label: 'Due Thu', tone: 'neutral'});
    expect(dueChip('2026-12-15', today)).toEqual({label: 'Due Tue', tone: 'neutral'});
    expect(dueChip('2026-12-16', today)).toEqual({label: 'Due Dec 16', tone: 'neutral'});
    expect(dueChip('2027-01-04T06:00:00.000Z', today)).toEqual({label: 'Due Jan 4', tone: 'neutral'});
  });

  it('turns amber on the last day and quietly says past due after', () => {
    expect(dueChip('2026-12-09', today)).toEqual({label: 'Due today', tone: 'warning'});
    expect(dueChip('2026-12-08', today)).toEqual({label: 'Past due', tone: 'quiet'});
    expect(dueChip('2026-03-08', '2026-03-09')).toEqual({label: 'Past due', tone: 'quiet'}); // across a clock change
  });

  it('shows nothing without a deadline or once the goal is done', () => {
    expect(dueChip(null, today)).toBeNull();
    expect(dueChip('2026-12-10', today, true)).toBeNull();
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
