/**
 * Amounts with their units, written in one place (docs/plan-wave-6.md section 4): components never build unit text
 * themselves: the challenge label (T28) and goal units ("15 min", "2.5 mi", "1 time", "40 pages", T29). The server
 * writes goal units with GoalUnit.java, in the same words; change both together.
 */

const numbers = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});

/** A number as people read it: "12,000", "3.1", "2.68". */
export function formatAmount(amount: number): string {
  return numbers.format(Number(amount) || 0);
}

/**
 * A challenge amount with the challenge's short label: "12,000 lb", "3.1 miles", "1 day" and "4 days" for a daily
 * challenge, or "12" alone when the challenge has no label.
 */
export function challengeAmount(amount: number, challenge: {format: string; unit?: string | null}): string {
  const number = formatAmount(amount);
  if (challenge.format === 'daily') return `${number} ${Number(amount) === 1 ? 'day' : 'days'}`;
  const label = challenge.format === 'completion' ? '' : (challenge.unit ?? '').trim();
  return label ? `${number} ${label}` : number;
}

// ---------------------------------------------------------------- goal units (T29)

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

/** A stored goal amount in words: "1 time", "15 min", "2.5 mi", "40 pages". */
export function goalAmount(amount: number, unit: string | null | undefined): string {
  const info = unitOf(unit);
  const value = fromStored(amount, unit);
  return `${formatAmount(value)} ${Math.abs(value) === 1 ? info.one : info.many}`;
}

/**
 * An amount where the goal's unit is understood: "12", "40 pages", "2.5 mi". Times leave the word out, as counted
 * goals always have ("Read 3 books": "1 of 3", not "1 of 3 times").
 */
export function formatTally(amount: number, unit: string | null | undefined): string {
  return unitOf(unit).unit === 'TIMES' ? formatAmount(amount) : goalAmount(amount, unit);
}

/** Progress against a target: "90 of 150 min", "1.5 of 3 mi", "2 of 4". */
export function formatProgress(done: number, target: number, unit: string | null | undefined): string {
  return `${formatAmount(fromStored(done, unit))} of ${formatTally(target, unit)}`;
}

/** A tally with no target: "12 so far", "40 pages so far". */
export const formatSoFar = (done: number, unit: string | null | undefined) => `${formatTally(done, unit)} so far`;
