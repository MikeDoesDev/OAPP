import {describe, expect, it} from 'vitest';
import {glance, glanceRow, weekShade, weeksSummary} from '@/features/group/glanceModel';
import type {TrackerGoal, TrackerWeek} from '@/features/group/trackerModel';

const week = (weekOf: string, logged: number, target: number | null, more: Partial<TrackerWeek> = {}): TrackerWeek => ({
  weekOf,
  logged,
  target,
  kept: target ? logged >= target : logged > 0,
  inProgress: false,
  partWeek: false,
  ...more,
});

const goal = (more: Partial<TrackerGoal>): TrackerGoal => ({
  id: 'g',
  title: 'Work out',
  kind: 'HABIT',
  unit: 'TIMES',
  visibility: 'GROUP',
  color: 'green',
  emoji: '💪',
  target: 3,
  progress: 0,
  dueOn: null,
  createdOn: '2026-08-24',
  completedOn: null,
  photoCount: 0,
  streak: 0,
  weeks: [],
  days: {},
  ...more,
});

// Fall 2026 starts Monday 24 August; "today" is Tuesday 15 September, the semester's fourth week.
const MONDAYS = ['2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'];
const TODAY = '2026-09-15';

describe('weekly shading', () => {
  it('shades a week in three steps by the share of its target reached', () => {
    expect(weekShade({logged: 0, target: 3})).toBe('none');
    expect(weekShade({logged: 1, target: 3})).toBe('some');
    expect(weekShade({logged: 2, target: 3})).toBe('some');
    expect(weekShade({logged: 3, target: 3})).toBe('full');
    expect(weekShade({logged: 5, target: 3})).toBe('full');
  });

  it('fills any week with a log when there is no target', () => {
    expect(weekShade({logged: 40, target: null})).toBe('full');
    expect(weekShade({logged: 0, target: null})).toBe('none');
  });

  it('treats a correction that brings a week to zero or below as nothing logged', () => {
    expect(weekShade({logged: -2, target: 3})).toBe('none');
  });

  it('measures a minutes habit against the target in force that week', () => {
    const row = glanceRow(
      goal({unit: 'MINUTES', weeks: [week('2026-08-24', 90, 150), week('2026-08-31', 150, 150), week('2026-09-07', 100, 100), week('2026-09-14', 30, 100, {inProgress: true})]}),
      MONDAYS,
      TODAY,
      0,
    );
    expect(row.cells.map((c) => c.shade)).toEqual(['some', 'full', 'full', 'some', 'future', 'future']);
  });

  it('outlines the current week and leaves future weeks empty', () => {
    const row = glanceRow(goal({weeks: [week('2026-09-14', 0, 3, {inProgress: true})]}), MONDAYS, TODAY, 0);
    expect(row.cells.filter((c) => c.current).map((c) => c.weekOf)).toEqual(['2026-09-14']);
    expect(row.cells.slice(4).every((c) => c.shade === 'future')).toBe(true);
  });

  it('leaves the weeks before a goal was set blank', () => {
    const row = glanceRow(goal({createdOn: '2026-09-02', weeks: [week('2026-08-31', 1, 3, {partWeek: true}), week('2026-09-07', 3, 3)]}), MONDAYS, TODAY, 0);
    expect(row.cells.map((c) => c.shade).slice(0, 3)).toEqual(['outside', 'some', 'full']);
  });

  it('gives a done one-time goal a single mark in its week', () => {
    const row = glanceRow(goal({kind: 'DONE', target: 1, completedOn: '2026-09-03'}), MONDAYS, TODAY, 0);
    expect(row.cells.map((c) => c.shade)).toEqual(['none', 'full', 'none', 'none', 'future', 'future']);
    expect(row.summary).toBe('done in the week of Aug 31');
    expect(glanceRow(goal({kind: 'DONE', target: 1}), MONDAYS, TODAY, 0).cells.filter((c) => c.shade === 'full')).toHaveLength(0);
  });

  it('shades a count goal by its weekly share from the tracker', () => {
    const row = glanceRow(goal({kind: 'COUNT', unit: 'PAGES', target: 300, weeks: [week('2026-08-24', 20, 19), week('2026-08-31', 5, 19)]}), MONDAYS, TODAY, 0);
    expect(row.cells.map((c) => c.shade).slice(0, 2)).toEqual(['full', 'some']);
  });

  it('takes the next preset for a goal without a color', () => {
    expect(glanceRow(goal({color: null}), MONDAYS, TODAY, 1).color).toBe('royal');
  });
});

describe('the table for screen readers', () => {
  it('says "N of M weeks", never counting the week in progress or a part week as a miss', () => {
    const weeks = [
      week('2026-08-31', 1, 3, {partWeek: true}),
      week('2026-09-07', 3, 3),
      week('2026-09-14', 0, 3, {inProgress: true}),
    ];
    expect(weeksSummary(goal({weeks}))).toBe('1 of 1 week');
    expect(weeksSummary(goal({weeks: [week('2026-08-24', 3, 3), week('2026-08-31', 0, 3), week('2026-09-07', 3, 3)]}))).toBe('2 of 3 weeks');
    expect(weeksSummary(goal({weeks: [week('2026-09-14', 3, 3, {inProgress: true})]}))).toBe('1 of 1 week');
    expect(weeksSummary(goal({weeks: [week('2026-09-14', 1, 3, {inProgress: true})]}))).toBe('no full weeks yet');
  });

  it('builds a row per goal over the semester\'s weeks', () => {
    const grid = glance({startsOn: '2026-08-24', endsOn: '2026-12-13', today: TODAY, goals: [goal({}), goal({id: 'h', title: 'Read'})]});
    expect(grid.columns).toHaveLength(16);
    expect(grid.columns[0]).toEqual({weekOf: '2026-08-24', month: 'A'});
    expect(grid.rows.map((r) => r.cells.length)).toEqual([16, 16]);
  });
});
