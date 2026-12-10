import {colorAt, mondayOf, semesterColumns, type Tracker, type TrackerGoal, type TrackerWeek} from '@/features/group/trackerModel';
import {calendarDay} from '@/lib/format';

/*
 * Semester at a glance (T33): every goal of a member as a row, the semester's weeks as columns, one screen. Built from
 * the goal tracker's answer (T32, GoalTracker.java): its weeks already carry what was logged and the target in force,
 * so a cell only needs the share reached. No combined score, and nothing compares members (D14).
 */

/**
 * A cell: `none` nothing logged, `some` part of the week's target, `full` the target reached (or, without a target,
 * anything logged; a "do it once" goal's done week). `future` weeks are empty; `outside` weeks are before the goal
 * was set (or outside the semester) and stay blank.
 */
export type GlanceShade = 'none' | 'some' | 'full' | 'future' | 'outside';

export type GlanceCell = {weekOf: string; shade: GlanceShade; current: boolean};

export type GlanceRow = {
  id: string;
  title: string;
  emoji: string | null;
  color: string;
  cells: GlanceCell[];
  /** For the table and screen readers: "9 of 12 weeks", "done in the week of Nov 3", "not done yet". */
  summary: string;
};

export type Glance = {
  /** One per week of the semester: its Monday and a month's initial where a month starts, or ''. */
  columns: Array<{weekOf: string; month: string}>;
  rows: GlanceRow[];
};

/** How much of a week's target was reached, in three steps. Without a target, anything logged reaches it. */
export function weekShade(week: Pick<TrackerWeek, 'logged' | 'target'>): 'none' | 'some' | 'full' {
  if (week.logged <= 0) return 'none';
  if (week.target == null || week.target <= 0) return 'full';
  return week.logged >= week.target ? 'full' : 'some';
}

/** A week that counts toward "N of M weeks": one that reached its target, or that's over and wasn't a part week. */
const counts = (w: TrackerWeek) => weekShade(w) === 'full' || (!w.inProgress && !w.partWeek);

/** "9 of 12 weeks": weeks that reached their target, of the weeks that count (as the tracker counts them). */
export function weeksSummary(goal: Pick<TrackerGoal, 'kind' | 'weeks' | 'completedOn'>): string {
  if (goal.kind === 'DONE') return goal.completedOn ? `done in the week of ${calendarDay(mondayOf(goal.completedOn))}` : 'not done yet';
  const counted = goal.weeks.filter(counts);
  const reached = counted.filter((w) => weekShade(w) === 'full').length;
  if (counted.length === 0) return 'no full weeks yet';
  return `${reached} of ${counted.length} ${counted.length === 1 ? 'week' : 'weeks'}`;
}

/** The goal's row: a cell per semester week, shaded by the share of that week's target reached. */
export function glanceRow(goal: TrackerGoal, mondays: string[], today: string, index: number): GlanceRow {
  const thisWeek = mondayOf(today);
  const weeks = new Map(goal.weeks.map((w) => [w.weekOf, w]));
  const doneWeek = goal.kind === 'DONE' && goal.completedOn ? mondayOf(goal.completedOn) : null;
  const firstWeek = mondayOf(goal.createdOn);
  const cells = mondays.map((weekOf): GlanceCell => {
    const current = weekOf === thisWeek;
    let shade: GlanceShade;
    if (weekOf > thisWeek) shade = 'future';
    else if (weekOf < firstWeek) shade = 'outside';
    else if (goal.kind === 'DONE') shade = weekOf === doneWeek ? 'full' : 'none';
    else {
      const week = weeks.get(weekOf);
      shade = week ? weekShade(week) : 'outside';
    }
    return {weekOf, shade, current};
  });
  return {id: goal.id, title: goal.title, emoji: goal.emoji, color: colorAt(goal.color, index), cells, summary: weeksSummary(goal)};
}

/** The whole grid for a member's tracker: the semester's weeks, and a row per goal the viewer may see. */
export function glance(tracker: Pick<Tracker, 'startsOn' | 'endsOn' | 'today' | 'goals'>): Glance {
  const columns = semesterColumns(tracker.startsOn, tracker.endsOn, tracker.today).map((c) => ({weekOf: c.weekOf, month: c.month}));
  const mondays = columns.map((c) => c.weekOf);
  return {columns, rows: tracker.goals.map((g, i) => glanceRow(g, mondays, tracker.today, i))};
}
