import type {MemberEvent} from '@/features/events/api';
import {eventEnd, eventStart} from '@/features/events/status';
import {isPointType} from '@/features/events/types';

/* What Home's "Coming up" card shows: the next three events, what each is worth, and a hint when none of them helps. */

export const COMING_UP_COUNT = 3;

const time = (iso: string) => new Date(iso).getTime();

/** Still to come or happening now: not cancelled, and the event hasn't ended (or its check-in is still open). */
export function isAhead(e: MemberEvent, now: number): boolean {
  return e.status !== 'CANCELLED' && (e.status === 'OPEN' || time(eventEnd(e)) > now);
}

/** Every event still ahead: open check-ins first, then by start time. */
export function eventsAhead(events: MemberEvent[], now: number): MemberEvent[] {
  return events
    .filter((e) => isAhead(e, now))
    .sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN') ||
      time(eventStart(a)) - time(eventStart(b)));
}

/** The category an event earns points in, or null when it earns none. */
export function earns(e: MemberEvent): string | null {
  return e.points > 0 && isPointType(e.category) ? e.category : null;
}

/** "+2 Service" for an event that earns points; null otherwise. */
export function pointsLabel(e: MemberEvent): string | null {
  const category = earns(e);
  return category ? `+${e.points} ${category}` : null;
}

export type ComingUp = {
  /** Up to three events, in the order shown. */
  next: MemberEvent[];
  /** The first later event in a category the member still needs, when none of the three earns one. */
  hint: {category: string; event: MemberEvent} | null;
};

/** `needed`: the categories the member hasn't finished yet. */
export function comingUp(events: MemberEvent[], needed: string[], now: number): ComingUp {
  const ahead = eventsAhead(events, now);
  const next = ahead.slice(0, COMING_UP_COUNT);
  const helps = (e: MemberEvent) => needed.includes(earns(e) ?? '');
  const later = next.some(helps) ? undefined : ahead.slice(COMING_UP_COUNT).find(helps);
  return {next, hint: later ? {category: earns(later)!, event: later} : null};
}

/**
 * When the card should look again: the soonest moment one of the shown events ends or opens its check-in, so the next
 * one slides in (and "Check-in open" appears) without waiting for the regular refresh. Null when nothing is due.
 */
export function nextChangeAt(shown: MemberEvent[], now: number): number | null {
  const moments = shown.flatMap((e) => [time(eventEnd(e)), time(e.closes_at), time(e.opens_at)]).filter((t) => t > now);
  return moments.length ? Math.min(...moments) : null;
}
