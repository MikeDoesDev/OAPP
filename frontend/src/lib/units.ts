/**
 * Units, written the same way everywhere (docs/plan-wave-6.md section 4). Components never spell a unit themselves:
 * they call these. The server has the same list and wording in GoalUnit.java; change both together.
 */

/** What a goal counts (T29). */
export type GoalUnit = 'TIMES' | 'MINUTES' | 'MILES' | 'PAGES';

export type UnitInfo = {
  unit: GoalUnit;
  /** The name on the unit picker. */
  label: string;
  /** In a sentence: "How many minutes?", "Minutes a week". */
  word: string;
  /** After a number: "1 time", "15 min", "2.5 mi", "40 pages". */
  one: string;
  many: string;
  /** Stored amounts per whole unit: miles are kept in tenths, the rest in ones. */
  scale: number;
  /** One step of the Log more stepper, in whole units. */
  step: number;
  /** What one tap logs, in whole units. */
  quick: number;
  /** The largest weekly habit, in whole units. */
  weeklyMax: number;
};

export const GOAL_UNITS: readonly UnitInfo[] = [
  {unit: 'TIMES', label: 'Times', word: 'times', one: 'time', many: 'times', scale: 1, step: 1, quick: 1, weeklyMax: 50},
  {unit: 'MINUTES', label: 'Minutes', word: 'minutes', one: 'min', many: 'min', scale: 1, step: 5, quick: 15, weeklyMax: 5000},
  {unit: 'MILES', label: 'Miles', word: 'miles', one: 'mi', many: 'mi', scale: 10, step: 0.5, quick: 1, weeklyMax: 100},
  {unit: 'PAGES', label: 'Pages', word: 'pages', one: 'page', many: 'pages', scale: 1, step: 1, quick: 10, weeklyMax: 5000},
];

/** A unit's details; Times for goals made before units (no value). */
export function unitOf(unit: string | null | undefined): UnitInfo {
  return GOAL_UNITS.find((u) => u.unit === unit) ?? GOAL_UNITS[0];
}

/** A stored amount (tenths of a mile) as the number a person reads (2.5). */
export const fromStored = (amount: number, unit: string | null | undefined) => amount / unitOf(unit).scale;

/** A number a person typed (2.5 miles) as the amount the server stores (25). */
export const toStored = (value: number, unit: string | null | undefined) => Math.round(value * unitOf(unit).scale);

/** "1,500", "2.5": at most one decimal, US grouping. */
export const formatNumber = (value: number) => value.toLocaleString('en-US', {maximumFractionDigits: 1});

/** A stored amount in words: "1 time", "15 min", "2.5 mi", "40 pages". */
export function formatAmount(amount: number, unit: string | null | undefined): string {
  const info = unitOf(unit);
  const value = fromStored(amount, unit);
  return `${formatNumber(value)} ${Math.abs(value) === 1 ? info.one : info.many}`;
}

/**
 * An amount where the goal's unit is understood: "12", "40 pages", "2.5 mi". Times leave the word out, as counted
 * goals always have ("Read 3 books": "1 of 3", not "1 of 3 times").
 */
export function formatTally(amount: number, unit: string | null | undefined): string {
  return unitOf(unit).unit === 'TIMES' ? formatNumber(amount) : formatAmount(amount, unit);
}

/** Progress against a target: "90 of 150 min", "1.5 of 3 mi", "2 of 4". */
export function formatProgress(done: number, target: number, unit: string | null | undefined): string {
  return `${formatNumber(fromStored(done, unit))} of ${formatTally(target, unit)}`;
}

/** A tally with no target: "12 so far", "40 pages so far". */
export const formatSoFar = (done: number, unit: string | null | undefined) => `${formatTally(done, unit)} so far`;
