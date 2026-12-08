import {calendarDay} from '@/lib/format';

/** What the weekly challenge screens share: the challenge and entry shapes, and how formats, dates and amounts read. */

export type ChallengeFormat = 'completion' | 'daily' | 'count' | 'rounds' | 'distance';

export type Challenge = {
  id: string;
  title: string;
  instructions: string;
  format: ChallengeFormat;
  unit: string;
  target: number;
  starts_on: string;
  ends_on: string;
  status: 'active' | 'upcoming' | 'past';
  participating: boolean;
  my_progress: number;
};

export type LogEntry = {
  id: string;
  member_id: string;
  display_name: string;
  entry_date: string;
  amount: number;
  note: string | null;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
  voided_by_name: string | null;
  group_name?: string;
  photo_id?: string | null;
};

export const PHOTO_TYPES = 'image/jpeg,image/png';

export function photoForm(file: File): FormData {
  const form = new FormData();
  form.append('photo', file);
  return form;
}

export type Standing = {name: string; participants: number; completed: number; score: number};

export const FORMAT_LABELS: Record<ChallengeFormat, string> = {
  completion: 'One-time completion',
  daily: 'Daily habit',
  count: 'Count',
  rounds: 'Completed rounds',
  distance: 'Distance',
};

/** Today's date in Central Time as YYYY-MM-DD, matching how the server checks entry dates. */
export function centralToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Chicago'}).format(now);
}

/** A challenge or entry date (a plain date, possibly sent as a server timestamp) as "Nov 9". */
export function shortDate(day: string): string {
  return calendarDay(day);
}

export function amountText(format: ChallengeFormat, amount: number, unit: string): string {
  if (format === 'completion') return 'Completed';
  if (format === 'daily') return 'Done for the day';
  return `${Number(amount)} ${unit}`;
}
