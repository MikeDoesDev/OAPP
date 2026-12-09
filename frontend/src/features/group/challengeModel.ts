import {calendarDay} from '@/lib/format';
import {challengeAmount} from '@/lib/units';

/** What the weekly challenge screens share: the challenge and entry shapes, and how formats, dates and amounts read. */

export type ChallengeFormat = 'completion' | 'daily' | 'count' | 'rounds' | 'distance';

/**
 * How groups are ranked. TOTAL adds up everything a group logged; PER_MEMBER divides that by the group's participants
 * frozen at publication; CAPPED_AVERAGE is each member's progress toward the target, capped at 100%, averaged (completion
 * challenges, and every challenge published before totals).
 */
export type Scoring = 'CAPPED_AVERAGE' | 'TOTAL' | 'PER_MEMBER';

export type Challenge = {
  id: string;
  title: string;
  instructions: string;
  format: ChallengeFormat;
  unit: string;
  target: number;
  starts_on: string;
  ends_on: string;
  /** Missing on challenges from before totals: they rank by the capped average. */
  scoring?: Scoring;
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

/**
 * One group's line on the leaderboard. Only the viewer's own group has `mine`, and only it carries `you`, the viewer's
 * own contribution. Never a list of members (D14).
 */
export type Standing = {
  name: string;
  participants: number;
  completed: number;
  score: number;
  total?: number;
  per_member?: number;
  mine?: boolean;
  you?: number | null;
};

/** A ranked group: the number it ranks by, and its bar's length from 0 to 1. */
export type RankedGroup = Standing & {value: number; share: number};

export const scoringOf = (c: {scoring?: Scoring}): Scoring => c.scoring ?? 'CAPPED_AVERAGE';

export const SCORING_LABELS: Record<Scoring, string> = {
  TOTAL: 'Ranked by total',
  PER_MEMBER: 'Ranked per member',
  CAPPED_AVERAGE: 'Ranked by average progress',
};

/**
 * Orders groups by the challenge's scoring (ties by name) and scales each bar: to the leader for totals, so the leader
 * fills the bar, and to 100% for the capped average, which is already a share.
 */
export function rankGroups(standings: Standing[], scoring: Scoring): RankedGroup[] {
  const valueOf = (s: Standing) =>
    Number(scoring === 'TOTAL' ? s.total : scoring === 'PER_MEMBER' ? s.per_member : s.score) || 0;
  const rows = standings
    .map((s) => ({...s, value: valueOf(s), share: 0}))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const scale = scoring === 'CAPPED_AVERAGE' ? 100 : Math.max(0, ...rows.map((r) => r.value));
  return rows.map((r) => ({...r, share: scale > 0 ? Math.min(Math.max(r.value / scale, 0), 1) : 0}));
}

/** The leaderboard after you log `amount` (1 for a day), shown before the server confirms it. */
export function addToMyGroup(standings: Standing[], amount: number): Standing[] {
  return standings.map((s) => {
    if (!s.mine) return s;
    const total = Number(s.total ?? 0) + amount;
    const participants = Number(s.participants) || 1;
    return {...s, total, per_member: Math.round((total / participants) * 100) / 100, you: Number(s.you ?? 0) + amount};
  });
}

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

/** One entry in a list of entries. */
export function amountText(c: Pick<Challenge, 'format' | 'unit'>, amount: number): string {
  if (c.format === 'completion') return 'Completed';
  if (c.format === 'daily') return 'Done for the day';
  return challengeAmount(amount, c);
}
