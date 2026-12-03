/** Event types (spec decision 18). Only the first three carry points; an event may also have no type. */
export const EVENT_TYPES = ['Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const POINT_TYPES: readonly string[] = ['Service', 'Brotherhood', 'Leadership'];
export const isPointType = (t: string | null | undefined) => !!t && POINT_TYPES.includes(t);

/**
 * What an event is, in a few words: "Service · 2 points" for a point type, "Gladiator Dash" for the types without
 * points, "Attendance only" for a typeless check-in event like a chapter meeting.
 */
export function typeLine(category: string | null | undefined, points: string): string {
  if (isPointType(category)) return `${category} · ${points}`;
  return category || 'Attendance only';
}
