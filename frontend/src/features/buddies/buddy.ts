import type {MemberEvent} from '@/features/events/api';
import {comingUp} from '@/features/progress/comingUp';
import type {BuddyEvent, BuddyView} from '@/features/buddies/api';

/* What the Home buddy card shows: why it is amber, and the buddy's next events that count toward what they still need. */

/** How many of the buddy's next events the card lists. */
export const BUDDY_NEXT_COUNT = 2;

/** The categories the buddy hasn't finished yet. */
export const stillNeeded = (view: BuddyView) =>
  Object.entries(view.categories).filter(([, s]) => s.remaining > 0).map(([name]) => name);

/**
 * Why the card turns amber, in words: behind pace in a category, or attendance under the officers' line. Empty when
 * all is well, and before any event has been held.
 */
export function buddyAlerts(view: BuddyView): string[] {
  const reasons: string[] = [];
  for (const [name, s] of Object.entries(view.categories)) {
    if (s.remaining === 0) continue;
    if (s.pace?.status === 'BEHIND') reasons.push(`A little behind on ${name}`);
    if (s.pace?.status === 'AT_RISK') reasons.push(`At risk on ${name}`);
  }
  if (view.attendancePercent !== null && view.attendancePercent < view.alertPercent) {
    reasons.push(`Attendance ${view.attendancePercent}%, under ${view.alertPercent}%`);
  }
  return reasons;
}

/** A buddy's event with the fields that belong to the buddy's own record left empty, for the shared Coming up rules. */
export const asMemberEvent = (e: BuddyEvent): MemberEvent => ({
  ...e, location: null, awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false,
});

/** The buddy's next events in categories they still need, chosen the same way as Home's Coming up card. */
export function buddyNext(view: BuddyView, now: number): BuddyEvent[] {
  const needed = stillNeeded(view);
  const helps = view.nextEvents.filter((e) => e.category !== null && needed.includes(e.category));
  return comingUp(helps.map(asMemberEvent), needed, now).next.slice(0, BUDDY_NEXT_COUNT);
}
