import type {GridMode} from '@/features/events/TimeGrid';

/* Which Events view to open. Kept apart from EventsPage so the app shell can link to Events without downloading it. */

export type EventsView = 'list' | GridMode | 'month';
export const VIEW_KEY = 'events-view';
const VIEWS: EventsView[] = ['list', 'day', '3day', 'week', 'month'];

/** The address for a view, e.g. /events/calendar?mode=week&day=2026-12-03. Month without a mode stays /events/calendar. */
export function eventsAddress(view: EventsView, day?: string | null): string {
  if (view === 'list') return '/events';
  const q = new URLSearchParams();
  if (view !== 'month') q.set('mode', view);
  if (day) q.set('day', day);
  return '/events/calendar' + (q.toString() ? '?' + q.toString() : '');
}

/** Where the Events tab goes: the last view chosen on this device, Week to start (mobile-ux-plan item 3, decision U1). */
export function eventsHome(): string {
  try {
    const saved = localStorage.getItem(VIEW_KEY) as EventsView | null;
    return eventsAddress(saved && VIEWS.includes(saved) ? saved : 'week');
  } catch {
    return eventsAddress('week');
  }
}
