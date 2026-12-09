import type {GoalKind, GoalUnit, GoalVisibility, GroupGoal} from '@/features/group/api';
import {ACCENTS} from '@/features/me/accents';
import {addDays, calendarDay} from '@/lib/format';
import {formatProgress, formatTally, unitOf} from '@/lib/units';

/*
 * The goal tracker (T32): how a member's goals fill up over a semester. The server (GoalTracker.java) works out each
 * day's amount and shade, the weeks and the streaks; these functions only lay them out as grids and words.
 */

/** How much time every tracker card shows. Semester is the reference's look and the default. */
export type TrackerView = 'day' | 'month' | 'semester';

/** A day's dot: 1 some, 2 a lot (or simply "logged" for goals that count times). Days with nothing logged are absent. */
export type Shade = 1 | 2;
export type TrackerDay = {amount: number; shade: Shade};

/** kept: on target for a habit, anything logged for a count goal. A week in progress or set mid-week is never a miss. */
export type TrackerWeek = {weekOf: string; logged: number; target: number | null; kept: boolean; inProgress: boolean; partWeek: boolean};

export type TrackerGoal = {
  id: string;
  title: string;
  kind: GoalKind;
  unit: GoalUnit;
  visibility: GoalVisibility;
  color: string | null;
  emoji: string | null;
  target: number | null;
  progress: number;
  dueOn: string | null;
  createdOn: string;
  completedOn: string | null;
  photoCount: number;
  /** Weeks in a row (section 2.7). */
  streak: number;
  /** Habits only. */
  weeksOnTarget?: number;
  weeksCounted?: number;
  weeks: TrackerWeek[];
  days: Record<string, TrackerDay>;
};

export type Tracker = {member: string; mine: boolean; startsOn: string; endsOn: string; today: string; goals: TrackerGoal[]};

/** What a tracker card shows, from the Group tab's goal (yours) or the tracker alone (a teammate's). */
export type CardGoal = Pick<GroupGoal, 'id' | 'title' | 'kind' | 'target' | 'progress' | 'week_progress' | 'completed_at' | 'due_on'> & {
  unit: GoalUnit;
  visibility: GoalVisibility;
  color: string;
  emoji: string | null;
  photoCount: number;
  streak: number;
  weeksOnTarget?: number;
  weeksCounted?: number;
  weeks: TrackerWeek[];
  days: Record<string, TrackerDay>;
};

// ---------------------------------------------------------------- dates

const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** The Monday of a day's week (weeks run Monday to Sunday, as everywhere in goals). */
export function mondayOf(day: string): string {
  const weekday = (new Date(utc(day)).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return addDays(day, -weekday);
}

/** A semester grid cell. Days outside the semester are blank; days after today are grey. */
export type GridDay = {day: string; inTerm: boolean; future: boolean};

export type SemesterColumn = {weekOf: string; /** A month's initial over the column where it starts, or ''. */ month: string; days: GridDay[]};

/**
 * The semester as weeks (columns) of 7 days (rows, Monday first), covering it whole from its dates, as in the
 * reference. A semester that starts mid-week leaves that week's earlier days blank. The month's initial sits over the
 * first column, and over each column holding the 1st of a month.
 */
export function semesterColumns(startsOn: string, endsOn: string, today: string): SemesterColumn[] {
  const columns: SemesterColumn[] = [];
  for (let monday = mondayOf(startsOn); monday <= endsOn; monday = addDays(monday, 7)) {
    const days = Array.from({length: 7}, (_, i) => {
      const day = addDays(monday, i);
      return {day, inTerm: day >= startsOn && day <= endsOn, future: day > today};
    });
    const firstOfMonth = days.find((d) => d.inTerm && d.day.endsWith('-01'));
    const start = columns.length === 0 ? days.find((d) => d.inTerm) : firstOfMonth;
    columns.push({weekOf: monday, month: start ? monthInitial(start.day) : '', days});
  }
  return columns;
}

const monthInitial = (day: string) => calendarDay(day, {month: 'narrow'});

/** The months a semester touches, as "2026-08". */
export function termMonths(startsOn: string, endsOn: string): string[] {
  const months: string[] = [];
  for (let month = startsOn.slice(0, 7); month <= endsOn.slice(0, 7); month = shiftMonth(month, 1)) months.push(month);
  return months;
}

/** "2026-11" moved by whole months. */
export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** The month the Month view opens on: this one, or the semester's nearest when today is outside it. */
export function startMonth(startsOn: string, endsOn: string, today: string): string {
  const month = today.slice(0, 7);
  if (month < startsOn.slice(0, 7)) return startsOn.slice(0, 7);
  if (month > endsOn.slice(0, 7)) return endsOn.slice(0, 7);
  return month;
}

export type MonthDay = GridDay & {inMonth: boolean};

/** One month as a calendar: Monday-to-Sunday rows from the week holding the 1st to the week holding the last day. */
export function monthRows(month: string, startsOn: string, endsOn: string, today: string): Array<{weekOf: string; days: MonthDay[]}> {
  const first = month + '-01';
  const last = addDays(shiftMonth(month, 1) + '-01', -1);
  const rows: Array<{weekOf: string; days: MonthDay[]}> = [];
  for (let monday = mondayOf(first); monday <= last; monday = addDays(monday, 7)) {
    rows.push({
      weekOf: monday,
      days: Array.from({length: 7}, (_, i) => {
        const day = addDays(monday, i);
        return {day, inMonth: day.slice(0, 7) === month, inTerm: day >= startsOn && day <= endsOn, future: day > today};
      }),
    });
  }
  return rows;
}

// ---------------------------------------------------------------- goals

/** A goal's color: its own preset, or the next preset in order for goals without one. */
export const colorAt = (color: string | null | undefined, index: number) => color ?? ACCENTS[index % ACCENTS.length].key;

/** What was logged in the week holding `today`. */
export function thisWeek(weeks: TrackerWeek[], today: string): number {
  return weeks.find((w) => w.weekOf === mondayOf(today))?.logged ?? 0;
}

/** Your own goal as a tracker card: the Group tab's numbers (they move at once on a check-in), the tracker's history. */
export function cardFromGroupGoal(g: GroupGoal, tracked: TrackerGoal | undefined, index: number): CardGoal {
  return {
    id: g.id, title: g.title, kind: g.kind, unit: g.unit ?? 'TIMES', visibility: g.visibility ?? 'GROUP', color: colorAt(g.color, index),
    emoji: g.emoji ?? null, target: g.target, progress: g.progress, week_progress: g.week_progress, completed_at: g.completed_at, due_on: g.due_on,
    photoCount: g.photo_count, streak: tracked?.streak ?? 0, weeksOnTarget: tracked?.weeksOnTarget, weeksCounted: tracked?.weeksCounted,
    weeks: tracked?.weeks ?? [], days: tracked?.days ?? {},
  };
}

/** A teammate's goal as a read-only tracker card, from the tracker alone. */
export function cardFromTracker(t: TrackerGoal, today: string, index: number): CardGoal {
  return {
    id: t.id, title: t.title, kind: t.kind, unit: t.unit, visibility: t.visibility, color: colorAt(t.color, index), emoji: t.emoji,
    target: t.target, progress: t.progress, week_progress: thisWeek(t.weeks, today), completed_at: t.completedOn, due_on: t.dueOn,
    photoCount: t.photoCount, streak: t.streak, weeksOnTarget: t.weeksOnTarget, weeksCounted: t.weeksCounted, weeks: t.weeks, days: t.days,
  };
}

/**
 * A check-in shown at once, before the server answers; its answer then replaces this (it owns the shades). A day
 * with a log shows at least "some" until then, and a Times goal's day is filled.
 */
export function withCheckIn(tracker: Tracker, goalId: string, amount: number): Tracker {
  const today = tracker.today;
  return {
    ...tracker,
    goals: tracker.goals.map((g) => {
      if (g.id !== goalId) return g;
      const was = g.days[today];
      const sum = (was?.amount ?? 0) + amount;
      const days = {...g.days};
      if (sum > 0) days[today] = {amount: sum, shade: g.kind === 'DONE' || g.unit === 'TIMES' ? 2 : (was?.shade ?? 1)};
      else delete days[today];
      const weeks = g.weeks.map((w) => (w.weekOf === mondayOf(today) ? {...w, logged: w.logged + amount} : w));
      return {...g, days, weeks};
    }),
  };
}

/** The streak chip: "🔥 3 wk", read out as "3 weeks in a row". None before the first week. */
export function streakText(streak: number): {short: string; long: string} | null {
  if (streak < 1) return null;
  return {short: `🔥 ${streak} wk`, long: `${streak} ${streak === 1 ? 'week' : 'weeks'} in a row`};
}

/** What today's check-in shows: nothing yet, a tick, or (a Times goal checked more than once) the count. */
export function checkInMark(goal: Pick<CardGoal, 'kind' | 'unit' | 'completed_at' | 'days'>, today: string): {kind: 'open'} | {kind: 'tick'} | {kind: 'count'; count: number} {
  if (goal.kind === 'DONE') return goal.completed_at ? {kind: 'tick'} : {kind: 'open'};
  const amount = goal.days[today]?.amount ?? 0;
  if (amount <= 0) return {kind: 'open'};
  return unitOf(goal.unit).unit === 'TIMES' && amount > 1 ? {kind: 'count', count: amount} : {kind: 'tick'};
}

/**
 * The words for a goal's grid, for screen readers (section 4): "Work out: 9 of 12 weeks on target, logged on 23 days".
 */
export function gridLabel(goal: CardGoal): string {
  const logged = Object.values(goal.days).filter((d) => d.amount > 0);
  const days = `logged on ${logged.length} ${logged.length === 1 ? 'day' : 'days'}`;
  if (goal.kind === 'DONE') return `${goal.title}: ${goal.completed_at ? 'done ' + calendarDay(goal.completed_at) : 'not done yet'}`;
  if (goal.kind === 'HABIT') {
    const counted = goal.weeksCounted ?? 0;
    return counted ? `${goal.title}: ${goal.weeksOnTarget ?? 0} of ${counted} ${counted === 1 ? 'week' : 'weeks'} on target, ${days}` : `${goal.title}: no full weeks yet, ${days}`;
  }
  const total = logged.reduce((sum, d) => sum + d.amount, 0);
  return `${goal.title}: ${formatTally(total, goal.unit)} ${days}`;
}

/** One week's result in words, as My month wrote it: "2 of 4", "40 pages", or nothing logged. */
export function weekResult(week: TrackerWeek, unit: GoalUnit): string {
  if (week.target != null && week.target > 0) return formatProgress(week.logged, week.target, unit);
  return week.logged > 0 ? formatTally(week.logged, unit) : '';
}

/** How a week went, in words: on target, this week, set mid-week, nothing logged. Never "failed" or "missed". */
export function weekNote(week: TrackerWeek, kind: GoalKind): string {
  if (week.inProgress) return 'this week';
  if (week.kept) return kind === 'HABIT' ? 'on target' : '';
  if (week.partWeek) return 'set mid-week';
  return week.logged === 0 ? 'nothing logged' : '';
}
