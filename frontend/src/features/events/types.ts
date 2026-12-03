/** Event types (spec decision 18). Only the first three carry points; an event may also have no type. */
export const EVENT_TYPES = ['Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const POINT_TYPES: readonly string[] = ['Service', 'Brotherhood', 'Leadership'];
export const isPointType = (t: string | null | undefined) => !!t && POINT_TYPES.includes(t);
