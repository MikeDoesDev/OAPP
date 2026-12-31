/* Dates and times. Every screen shows Central Time, wherever the member's phone thinks it is. */

export const ZONE = 'America/Chicago';

/** Formats a timestamp; a missing or malformed one renders as nothing instead of crashing the screen. */
function format(iso: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-US', {timeZone: ZONE, ...options}).format(date);
}

/** Date and time, e.g. "Nov 15, 2026, 6:30 PM". */
export const formatTime = (iso: string) => format(iso, {dateStyle: 'medium', timeStyle: 'short'});

/** Time only, e.g. "6:30 PM". */
export const timeOnly = (iso: string) => format(iso, {hour: 'numeric', minute: '2-digit'});

/** Short date, e.g. "Nov 15". */
export const shortDate = (iso: string) => format(iso, {month: 'short', day: 'numeric'});

/** Long day, e.g. "Sunday, November 15". */
export const longDay = (iso: string) => format(iso, {weekday: 'long', month: 'long', day: 'numeric'});

/** One part of a date, e.g. datePart(iso, {month: 'short'}) → "Nov". */
export const datePart = (iso: string, options: Intl.DateTimeFormatOptions) => format(iso, options);

/** Calendar day in Central Time as "2026-11-15"; used to group events by day and month. */
export function dayKey(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(date);
}

/** Month heading, e.g. "November 2026". */
export const monthLabel = (iso: string) => format(iso, {month: 'long', year: 'numeric'});

/** Today's calendar day in Central Time as "2026-11-15". */
export const todayCentral = () => new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(new Date());

/**
 * The calendar-date part of a server date. Database dates can arrive as "2026-12-13" or, through the JSON library,
 * as "2026-12-13T06:00:00.000Z" (midnight in the server's zone); the first ten characters are the date either way.
 * Use it for <input type="date"> values. Returns '' for anything else.
 */
export function dateOnly(value: string | null | undefined): string {
  const day = (value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
}

/** A plain calendar date ("2026-12-13", or a server timestamp of it) as "Dec 13", with no timezone shifting. */
export function calendarDay(day: string, options: Intl.DateTimeFormatOptions = {month: 'short', day: 'numeric'}): string {
  const plain = dateOnly(day);
  if (!plain) return '';
  const [y, m, d] = plain.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', options);
}

/** "3 days ago", "in 2 hours": for activity feeds and notifications. */
export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const formatter = new Intl.RelativeTimeFormat('en-US', {numeric: 'auto'});
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  return 'just now';
}

/** Midnight Central Time at the start of a calendar day ("2026-11-15") as an ISO instant. */
export function centralMidnight(day: string): string {
  for (const offset of [5, 6]) {
    const at = new Date(`${day}T0${offset}:00:00Z`);
    if (dayKey(at.toISOString()) === day && format(at.toISOString(), {hour: '2-digit', hourCycle: 'h23'}) === '00') return at.toISOString();
  }
  return new Date(`${day}T06:00:00Z`).toISOString();
}

/** A calendar day moved by whole days: addDays("2026-11-30", 1) → "2026-12-01". */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday of a calendar day's week, Monday to Sunday: mondayOf("2026-12-06") → "2026-11-30". */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}
