import {describe, expect, it} from 'vitest';
import {
  checkInMark,
  colorAt,
  gridLabel,
  mondayOf,
  monthRows,
  semesterColumns,
  startMonth,
  streakText,
  termMonths,
  weekNote,
  weekResult,
  withCheckIn,
  type CardGoal,
  type Tracker,
} from '@/features/group/trackerModel';

describe('semester grid', () => {
  it('lays a semester out as weeks of 7 days, Monday first', () => {
    // Fall 2026: Monday 24 August to Sunday 13 December, 16 full weeks.
    const columns = semesterColumns('2026-08-24', '2026-12-13', '2026-11-10');
    expect(columns).toHaveLength(16);
    expect(columns.every((c) => c.days.length === 7)).toBe(true);
    expect(columns[0].days[0]).toEqual({day: '2026-08-24', inTerm: true, future: false});
    expect(columns[15].days[6]).toEqual({day: '2026-12-13', inTerm: true, future: true});
    expect(columns.map((c) => c.month).filter(Boolean)).toEqual(['A', 'S', 'O', 'N', 'D']);
    expect(columns[1].month).toBe('S'); // the week of Aug 31 holds Sep 1
  });

  it('leaves the days before a mid-week start and after a mid-week end blank', () => {
    // Starts Wednesday 14 January 2026, ends Friday 8 May.
    const columns = semesterColumns('2026-01-14', '2026-05-08', '2026-01-20');
    expect(columns[0].weekOf).toBe('2026-01-12');
    expect(columns[0].days.map((d) => d.inTerm)).toEqual([false, false, true, true, true, true, true]);
    expect(columns[0].month).toBe('J'); // the first column is labelled by its first day in the term
    const last = columns.at(-1)!;
    expect(last.weekOf).toBe('2026-05-04');
    expect(last.days.map((d) => d.inTerm)).toEqual([true, true, true, true, true, false, false]);
    expect(columns).toHaveLength(17);
    expect(columns[1].days.map((d) => d.future)).toEqual([false, false, true, true, true, true, true]); // today is Tue 20 Jan
  });

  it('finds the Monday of any day, across months and years', () => {
    expect(mondayOf('2026-11-10')).toBe('2026-11-09');
    expect(mondayOf('2026-11-09')).toBe('2026-11-09');
    expect(mondayOf('2026-11-15')).toBe('2026-11-09');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });
});

describe('month view', () => {
  it('shows a month as Monday-to-Sunday rows, with days outside the semester marked', () => {
    const rows = monthRows('2026-08', '2026-08-24', '2026-12-13', '2026-11-10');
    expect(rows.map((r) => r.weekOf)).toEqual(['2026-07-27', '2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31']);
    expect(rows[0].days[0]).toMatchObject({day: '2026-07-27', inMonth: false, inTerm: false});
    expect(rows[3].days[6]).toMatchObject({day: '2026-08-23', inMonth: true, inTerm: false});
    expect(rows[4].days[0]).toMatchObject({day: '2026-08-24', inMonth: true, inTerm: true});
    expect(rows[5].days[1]).toMatchObject({day: '2026-09-01', inMonth: false, inTerm: true});
  });

  it('steps through the semester months and opens on this one', () => {
    expect(termMonths('2026-08-24', '2026-12-13')).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(termMonths('2026-12-01', '2027-01-15')).toEqual(['2026-12', '2027-01']);
    expect(startMonth('2026-08-24', '2026-12-13', '2026-11-10')).toBe('2026-11');
    expect(startMonth('2026-08-24', '2026-12-13', '2027-01-04')).toBe('2026-12');
    expect(startMonth('2026-08-24', '2026-12-13', '2026-08-01')).toBe('2026-08');
  });

  it('writes each week the way My month did, never as a failure', () => {
    const week = {weekOf: '2026-11-02', logged: 2, target: 4, kept: false, inProgress: false, partWeek: false};
    expect(weekResult(week, 'TIMES')).toBe('2 of 4');
    expect(weekResult({...week, logged: 90, target: 150}, 'MINUTES')).toBe('90 of 150 min');
    expect(weekResult({...week, target: null, logged: 40}, 'PAGES')).toBe('40 pages');
    expect(weekResult({...week, target: null, logged: 0}, 'PAGES')).toBe('');
    expect(weekNote({...week, logged: 0}, 'HABIT')).toBe('nothing logged');
    expect(weekNote({...week, inProgress: true}, 'HABIT')).toBe('this week');
    expect(weekNote({...week, partWeek: true}, 'HABIT')).toBe('set mid-week');
    expect(weekNote({...week, kept: true}, 'HABIT')).toBe('on target');
  });
});

const card = (fields: Partial<CardGoal>): CardGoal => ({
  id: 'g', title: 'Work out', kind: 'HABIT', unit: 'TIMES', visibility: 'GROUP', color: 'green', emoji: null, target: 3, progress: 0,
  week_progress: 0, completed_at: null, due_on: null, photoCount: 0, streak: 0, weeks: [], days: {}, ...fields,
});

describe('tracker cards', () => {
  it('gives goals without a color the next preset in order', () => {
    expect([0, 1, 6].map((i) => colorAt(null, i))).toEqual(['navy', 'royal', 'navy']);
    expect(colorAt('gold', 0)).toBe('gold');
  });

  it('shows a tick once today is logged, and the count when a Times goal is checked more than once', () => {
    expect(checkInMark(card({}), '2026-11-10')).toEqual({kind: 'open'});
    expect(checkInMark(card({days: {'2026-11-10': {amount: 1, shade: 2}}}), '2026-11-10')).toEqual({kind: 'tick'});
    expect(checkInMark(card({days: {'2026-11-10': {amount: 2, shade: 2}}}), '2026-11-10')).toEqual({kind: 'count', count: 2});
    expect(checkInMark(card({unit: 'MINUTES', days: {'2026-11-10': {amount: 30, shade: 1}}}), '2026-11-10')).toEqual({kind: 'tick'});
    expect(checkInMark(card({kind: 'DONE', completed_at: '2026-11-03T18:00:00Z'}), '2026-11-10')).toEqual({kind: 'tick'});
  });

  it('counts streaks in weeks', () => {
    expect(streakText(0)).toBeNull();
    expect(streakText(1)).toEqual({short: '🔥 1 wk', long: '1 week in a row'});
    expect(streakText(3)?.long).toBe('3 weeks in a row');
  });

  it('labels every grid in words', () => {
    const days = {'2026-11-03': {amount: 1, shade: 2 as const}, '2026-11-04': {amount: 2, shade: 2 as const}};
    expect(gridLabel(card({weeksOnTarget: 9, weeksCounted: 12, days}))).toBe('Work out: 9 of 12 weeks on target, logged on 2 days');
    expect(gridLabel(card({weeksCounted: 0}))).toBe('Work out: no full weeks yet, logged on 0 days');
    expect(gridLabel(card({title: 'Read', kind: 'COUNT', unit: 'PAGES', days: {'2026-11-03': {amount: 40, shade: 1}}}))).toBe('Read: 40 pages logged on 1 day');
    expect(gridLabel(card({title: 'Call', kind: 'DONE', completed_at: '2026-11-06'}))).toBe('Call: done Nov 6');
  });

  it('shows a check-in at once, until the server answers', () => {
    const tracker: Tracker = {member: 'm', mine: true, startsOn: '2026-08-24', endsOn: '2026-12-13', today: '2026-11-10', goals: [{
      id: 'g', title: 'Pray', kind: 'HABIT', unit: 'MINUTES', visibility: 'GROUP', color: null, emoji: null, target: 150, progress: 0, dueOn: null,
      createdOn: '2026-11-02', completedOn: null, photoCount: 0, streak: 0,
      weeks: [{weekOf: '2026-11-09', logged: 0, target: 150, kept: false, inProgress: true, partWeek: false}], days: {},
    }]};
    const after = withCheckIn(tracker, 'g', 15);
    expect(after.goals[0].days['2026-11-10']).toEqual({amount: 15, shade: 1});
    expect(after.goals[0].weeks[0].logged).toBe(15);
    expect(withCheckIn(after, 'g', -15).goals[0].days).toEqual({});
  });
});
