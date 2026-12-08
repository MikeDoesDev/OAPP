import type {Semester} from '@/app/session';
import {withQuery} from '@/lib/api';
import {addDays, dateOnly, todayCentral} from '@/lib/format';

/** A member's own semester recap (GET /api/me/recap). Own numbers only, never a comparison with anyone (D14). */
export type Recap = {
  semester: {id: string; name: string; startsOn: string | null; endsOn: string | null};
  firstName: string;
  categories: Array<{name: string; earned: number; required: number; complete: boolean}>;
  categoriesCompleted: number;
  eventsAttended: number;
  firstEvent: {title: string; on: string} | null;
  /** "2026-10" and how many events were attended that month. */
  busiestMonth: {month: string; events: number} | null;
  mandatoryHeld: number;
  mandatoryAttended: number;
  /** Share of mandatory meetings attended, excused ones left out; null when none were held. */
  mandatoryPercent: number | null;
  longestStreak: number;
  gdComplete: boolean;
  goalsCompleted: number;
  challengeRounds: number;
};

export const recapPath = (semesterId: string) => withQuery('/api/me/recap', {semesterId});

/** The recap opens this many days before a semester's last day (same rule as the server). */
export const RECAP_OPENS_DAYS = 14;

/** The day a semester's recap opens, or null without an end date (it then opens once the semester is closed). */
export function recapOpensOn(semester: Semester): string | null {
  const end = dateOnly(semester.ends_on);
  return end ? addDays(end, -RECAP_OPENS_DAYS) : null;
}

export function recapIsOpen(semester: Semester | undefined, today = todayCentral()): boolean {
  if (!semester) return false;
  if (semester.closed) return true;
  const opens = recapOpensOn(semester);
  return !!opens && today >= opens;
}

/** "2026-10" → "October". */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {month: 'long'});
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** One sentence with every number on the share card: its alt text, and what screen readers hear. */
export function recapSummary(r: Recap): string {
  const parts = [
    `${r.firstName ? r.firstName + "'s" : 'My'} ${r.semester.name} with One Army: ${plural(r.eventsAttended, 'event')} attended`,
    `${r.categoriesCompleted} of ${r.categories.length} point categories complete`,
  ];
  if (r.mandatoryPercent !== null) parts.push(`${r.mandatoryPercent}% of mandatory meetings`);
  if (r.longestStreak > 0) parts.push(`a longest streak of ${r.longestStreak} in a row`);
  return parts.join(', ') + '.';
}
