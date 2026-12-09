/**
 * Amounts with their units, written in one place (docs/plan-wave-6.md section 4): components never build unit text
 * themselves. T28 adds the challenge label; T29 adds goal units ("15 min", "2.5 mi", "1 time", "40 pages") here.
 */

const numbers = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});

/** A number as people read it: "12,000", "3.1", "2.68". */
export function formatAmount(amount: number): string {
  return numbers.format(Number(amount) || 0);
}

/**
 * A challenge amount with the challenge's short label: "12,000 lb", "3.1 miles", "1 day" and "4 days" for a daily
 * challenge, or "12" alone when the challenge has no label.
 */
export function challengeAmount(amount: number, challenge: {format: string; unit?: string | null}): string {
  const number = formatAmount(amount);
  if (challenge.format === 'daily') return `${number} ${Number(amount) === 1 ? 'day' : 'days'}`;
  const label = challenge.format === 'completion' ? '' : (challenge.unit ?? '').trim();
  return label ? `${number} ${label}` : number;
}
