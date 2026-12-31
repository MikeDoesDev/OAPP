/**
 * Amounts with their units, written in one place (docs/plan-wave-6.md section 4): components never build unit text
 * themselves: the challenge label (T28), and the units goals had before they were weekly boxes ("15 min", "2.5 mi",
 * "40 pages", T29).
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

/** What goals counted before they were weekly boxes (T29 to T42). Their amounts stay readable in history. */
export type GoalUnit = 'TIMES' | 'MINUTES' | 'MILES' | 'PAGES';

/** After a number, one or many, and stored amounts per whole unit: miles are kept in tenths, the rest in ones. */
const GOAL_UNITS: Record<GoalUnit, {one: string; many: string; scale: number}> = {
  TIMES: {one: 'time', many: 'times', scale: 1},
  MINUTES: {one: 'min', many: 'min', scale: 1},
  MILES: {one: 'mi', many: 'mi', scale: 10},
  PAGES: {one: 'page', many: 'pages', scale: 1},
};

/** A unit's key; Times for goals made before units (no value). */
const unitOf = (unit: string | null | undefined): GoalUnit => (unit && unit in GOAL_UNITS ? (unit as GoalUnit) : 'TIMES');

/** A stored amount (tenths of a mile) as the number a person reads (2.5). */
const fromStored = (amount: number, unit: string | null | undefined) => amount / GOAL_UNITS[unitOf(unit)].scale;

/**
 * An amount where the goal's unit is understood: "12", "40 pages", "2.5 mi". Times leave the word out, as counted
 * goals always have ("Read 3 books": "1 of 3", not "1 of 3 times").
 */
export function formatTally(amount: number, unit: string | null | undefined): string {
  const value = fromStored(amount, unit);
  const {one, many} = GOAL_UNITS[unitOf(unit)];
  return unitOf(unit) === 'TIMES' ? formatAmount(value) : `${formatAmount(value)} ${Math.abs(value) === 1 ? one : many}`;
}

/** Progress against a target: "90 of 150 min", "1.5 of 3 mi", "2 of 4". */
export function formatProgress(done: number, target: number, unit: string | null | undefined): string {
  return `${formatAmount(fromStored(done, unit))} of ${formatTally(target, unit)}`;
}

/** A tally with no target: "12 so far", "40 pages so far". */
export const formatSoFar = (done: number, unit: string | null | undefined) => `${formatTally(done, unit)} so far`;
