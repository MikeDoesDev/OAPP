/** Date and time in Central Time, e.g. "Nov 15, 2026, 6:30 PM". Every screen shows Central Time. */

export const formatTime = (value: string) =>
  new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Chicago'}).format(
    new Date(value),
  );
