import {addDays, dayKey, shortDate} from '@/lib/format';

/* When a notification happened, in the words of a phone's notification center. Central Time, like every screen. */

export type DayGroup = 'upcoming' | 'today' | 'yesterday' | 'earlier';

export const dayGroupLabels: Record<DayGroup, string> = {
  upcoming: 'Coming up',
  today: 'Today',
  yesterday: 'Yesterday',
  earlier: 'Earlier',
};

const dayGroupOrder: DayGroup[] = ['upcoming', 'today', 'yesterday', 'earlier'];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const centralDay = (time: number) => dayKey(new Date(time).toISOString());

/** Which heading a notification sits under. Upcoming mandatory events (a later day) come first. */
export function dayGroup(iso: string, now = Date.now()): DayGroup {
  const day = dayKey(iso);
  const today = centralDay(now);
  if (!day || day < addDays(today, -1)) return 'earlier';
  if (day > today) return 'upcoming';
  return day === today ? 'today' : 'yesterday';
}

/** "Now", "2 min", "1 h", "Yesterday", then "Dec 3" ("Dec 3, 2025" in another year); ahead: "In 2 h", "Tomorrow". */
export function shortWhen(iso: string, now = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const day = dayKey(iso);
  const today = centralDay(now);
  const away = Math.abs(time - now);
  const ahead = time > now;
  if (day === today) {
    if (away < MINUTE) return 'Now';
    const amount = away < HOUR ? `${Math.floor(away / MINUTE)} min` : `${Math.floor(away / HOUR)} h`;
    return ahead ? `In ${amount}` : amount;
  }
  if (day === addDays(today, -1)) return 'Yesterday';
  if (day === addDays(today, 1)) return 'Tomorrow';
  return day.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${shortDate(iso)}, ${day.slice(0, 4)}`;
}

/** Items under their headings, in heading order, keeping each item's place within its group. Empty groups are left out. */
export function groupByDay<T extends {occurredAt: string}>(items: T[], now = Date.now()): {group: DayGroup; items: T[]}[] {
  return dayGroupOrder
    .map((group) => ({group, items: items.filter((item) => dayGroup(item.occurredAt, now) === group)}))
    .filter(({items}) => items.length > 0);
}
