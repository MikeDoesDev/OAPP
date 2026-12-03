import {typeLine} from '@/features/events/types';
import {Lock} from 'lucide-react';
import {Badge, type Tone} from '@/components/kit';
import type {EventStatus, MemberEvent} from '@/features/events/api';

/** How each attendance status reads to a member. Color always comes with the word. */
export const EVENT_STATUS: Record<EventStatus, {label: string; tone: Tone; explain: string}> = {
  ATTENDED: {label: 'Attended', tone: 'success', explain: 'You checked in and the points are on your record.'},
  LATE: {label: 'Late', tone: 'warning', explain: 'You checked in after the late cutoff.'},
  CREDIT_REMOVED: {label: 'Credit removed', tone: 'warning', explain: 'An officer removed the credit for this event. Ask an officer if that looks wrong.'},
  OPEN: {label: 'Check-in open', tone: 'info', explain: 'Scan the QR code at the event to check in.'},
  UPCOMING: {label: 'Upcoming', tone: 'neutral', explain: 'Check-in opens at the start time. Scan the QR code at the event.'},
  MISSED: {label: 'Missed', tone: 'danger', explain: 'This mandatory event counts as an unexcused absence.'},
  EXCUSED: {label: 'Excused', tone: 'warning', explain: 'An officer excused this absence. It does not count against you, and it adds no points.'},
  NOT_ATTENDED: {label: "Didn't attend", tone: 'neutral', explain: 'This event was optional, so nothing counts against you.'},
  CANCELLED: {label: 'Cancelled', tone: 'neutral', explain: 'This event was cancelled. It does not count for or against anyone.'},
  HAPPENING: {label: 'Happening now', tone: 'info', explain: 'On the One Army calendar. There is no check-in and no points for it.'},
  ENDED: {label: '', tone: 'neutral', explain: 'On the One Army calendar. There was no check-in and no points for it.'},
};

/** Badges for one event: mandatory, the member's status, and any excuse request. */
export function EventBadges({event: e}: {event: MemberEvent}) {
  const status = EVENT_STATUS[e.status];
  const showExcuse = e.status !== 'EXCUSED' && e.status !== 'ATTENDED';
  return (
    <div className="event-tags">
      {e.mandatory && <Badge tone="brand">Mandatory</Badge>}
      {e.restricted && <Badge icon={Lock}>Restricted</Badge>}
      {e.status !== 'UPCOMING' && status.label && <Badge tone={status.tone}>{status.label}</Badge>}
      {showExcuse && e.absence_status === 'PENDING' && <Badge tone="warning">Excuse pending</Badge>}
      {showExcuse && e.absence_status === 'APPROVED' && <Badge tone="warning">Excused</Badge>}
      {showExcuse && e.absence_status === 'DENIED' && <Badge>Excuse denied</Badge>}
    </div>
  );
}

/** When the event itself starts and ends. Older responses (and the mocks) only carry the check-in window. */
export const eventStart = (e: Pick<MemberEvent, 'starts_at' | 'opens_at'>) => e.starts_at ?? e.opens_at;
export const eventEnd = (e: Pick<MemberEvent, 'ends_at' | 'closes_at'>) => e.ends_at ?? e.closes_at;
/** True when check-in opens or closes at a different time from the event (docs/decisions.md D2). */
export const windowDiffers = (e: Pick<MemberEvent, 'starts_at' | 'ends_at' | 'opens_at' | 'closes_at'>) =>
  new Date(eventStart(e)).getTime() !== new Date(e.opens_at).getTime() || new Date(eventEnd(e)).getTime() !== new Date(e.closes_at).getTime();

/** True for calendar-only events: no check-in, no points. */
export const isCalendarOnly = (e: Pick<MemberEvent, 'kind'>) => e.kind === 'CALENDAR';

/** The line under an event's title: "7:30 PM · Service · 2 points", or "All day" / a time for calendar-only events. */
export function eventMeta(e: MemberEvent, timeOf: (iso: string) => string): string {
  const when = e.all_day ? 'All day' : timeOf(eventStart(e));
  return isCalendarOnly(e) ? when : `${when} · ${typeLine(e.category, pointsText(e))}`;
}

/** "+2 points" once earned, otherwise what the event is worth. */
export function pointsText(e: MemberEvent): string {
  const earned = (e.status === 'ATTENDED' || e.status === 'LATE') && e.awarded_points !== null;
  const n = earned ? e.awarded_points! : e.points;
  return `${earned ? '+' : ''}${n} ${e.points === 1 ? 'point' : 'points'}`;
}
