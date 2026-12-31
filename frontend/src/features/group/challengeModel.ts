import {addDays, calendarDay, dateOnly} from '@/lib/format';
import {challengeAmount} from '@/lib/units';

/** What the weekly challenge screens share: the challenge and entry shapes, and how formats, dates and amounts read. */

/**
 * Two kinds are published (T43): "completion" is Everyone does it, "count" is a Group total. The other three are older
 * challenges, which still take entries and keep their results.
 */
export type ChallengeFormat = 'completion' | 'daily' | 'count' | 'rounds' | 'distance';

/**
 * How groups are ranked. TOTAL adds up everything a group logged; PER_MEMBER divides that by the group's participants
 * frozen at publication; CAPPED_AVERAGE is each member's progress toward the target, capped at 100%, averaged (Everyone
 * does it, where that's the share of the group that's done, and every challenge published before totals).
 */
export type Scoring = 'CAPPED_AVERAGE' | 'TOTAL' | 'PER_MEMBER';

export type Challenge = {
  id: string;
  title: string;
  instructions: string;
  format: ChallengeFormat;
  unit: string;
  /** Per member. A group total has none, unless it's from before T43. */
  target: number | null;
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

/** A ranked group: its rank (null while it has nothing), the number it ranks by, and its bar's length from 0 to 1. */
export type RankedGroup = Standing & {rank: number | null; value: number; share: number};

export const scoringOf = (c: {scoring?: Scoring}): Scoring => c.scoring ?? 'CAPPED_AVERAGE';

export const SCORING_LABELS: Record<Scoring, string> = {
  TOTAL: 'Ranked by total',
  PER_MEMBER: 'Ranked per member',
  CAPPED_AVERAGE: 'Ranked by average progress',
};

/**
 * Orders groups by the challenge's scoring and scales each bar: to the leader for totals, so the leader fills the bar,
 * and to 100% for the capped average, which is already a share. Tied groups share a rank (1, 1, 3), in order of name.
 */
export function rankGroups(standings: Standing[], scoring: Scoring): RankedGroup[] {
  const valueOf = (s: Standing) =>
    Number(scoring === 'TOTAL' ? s.total : scoring === 'PER_MEMBER' ? s.per_member : s.score) || 0;
  const rows = standings
    .map((s) => ({...s, rank: null, value: valueOf(s), share: 0}))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const scale = scoring === 'CAPPED_AVERAGE' ? 100 : Math.max(0, ...rows.map((r) => r.value));
  return rows.map((r) => ({...r, rank: r.value > 0 ? rows.findIndex((o) => o.value === r.value) + 1 : null, share: scale > 0 ? Math.min(Math.max(r.value / scale, 0), 1) : 0}));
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

/** The standings of an "Everyone does it" challenge after you mark it done, or take it back, before the server confirms. */
export function markMine(standings: Standing[], done: boolean): Standing[] {
  return standings.map((s) => {
    if (!s.mine || Number(s.you ?? 0) >= 1 === done) return s;
    const completed = Number(s.completed) + (done ? 1 : -1);
    return {...s, completed, score: Math.round((1000 * completed) / (Number(s.participants) || 1)) / 10, you: done ? 1 : 0};
  });
}

export const FORMAT_LABELS: Record<ChallengeFormat, string> = {
  completion: 'Everyone does it',
  daily: 'Daily habit',
  count: 'Group total',
  rounds: 'Completed rounds',
  distance: 'Distance',
};

/** When a challenge opens or closes, as people say it: "Ends Monday night, Jan 18", "Ends tonight", "Ended Jan 18". */
export function deadline(c: Pick<Challenge, 'status' | 'starts_on' | 'ends_on'>, today: string): string {
  if (c.status === 'past') return `Ended ${calendarDay(c.ends_on)}`;
  if (c.status === 'upcoming') return `Starts ${calendarDay(c.starts_on, {weekday: 'long', month: 'short', day: 'numeric'})}`;
  if (dateOnly(c.ends_on) === today) return 'Ends tonight';
  return `Ends ${calendarDay(c.ends_on, {weekday: 'long'})} night, ${calendarDay(c.ends_on)}`;
}

export type Week = {start: string; end: string};

/**
 * The challenge week runs from Tuesday, when the chapter meets, to the next Monday night. "This week" starts today; "next"
 * starts next Tuesday, and is what an officer means from Saturday on (`suggested`).
 */
export function challengeWeeks(today: string): {current: Week; next: Week; suggested: Week} {
  const toMonday = (8 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7;
  const current = {start: today, end: addDays(today, toMonday)};
  const next = {start: addDays(current.end, 1), end: addDays(current.end, 7)};
  return {current, next, suggested: toMonday > 2 ? current : next};
}

/**
 * What the board shows: open challenges, then upcoming ones, then the past. While nothing is open, the last one to end
 * stays on top with its results.
 */
export function arrange(all: Challenge[]): {current: Challenge[]; upcoming: Challenge[]; past: Challenge[]} {
  const active = all.filter((c) => c.status === 'active');
  const past = all.filter((c) => c.status === 'past').sort((a, b) => dateOnly(b.ends_on).localeCompare(dateOnly(a.ends_on)));
  return {
    current: active.length ? active : past.slice(0, 1),
    upcoming: all.filter((c) => c.status === 'upcoming').reverse(), // the next one first
    past: active.length ? past : past.slice(1),
  };
}

/** One entry in a list of entries. */
export function amountText(c: Pick<Challenge, 'format' | 'unit'>, amount: number): string {
  if (c.format === 'completion') return 'Done';
  if (c.format === 'daily') return 'Done for the day';
  return challengeAmount(amount, c);
}
