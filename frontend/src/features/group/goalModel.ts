import type {GroupGoal} from '@/features/group/api';
import {calendarDay} from '@/lib/format';
import {formatAmount, formatProgress, formatSoFar, unitOf} from '@/lib/units';

/* What a goal card shows, as plain functions (T29). The teammate sheet (T31) and the tracker (T32) reuse them. */

type Progress = Pick<GroupGoal, 'kind' | 'unit' | 'target' | 'progress' | 'week_progress' | 'completed_at'>;

/** How far along a goal is, in the words a member would use: "90 of 150 min this week", "1 of 3", "Done". */
export function goalProgressText(g: Progress): string {
  if (g.kind === 'DONE') return g.completed_at ? 'Done' : 'Not done yet';
  if (g.kind === 'HABIT') return `${formatProgress(g.week_progress, g.target ?? 0, g.unit)} this week`;
  return g.target === null ? formatSoFar(g.progress, g.unit) : formatProgress(g.progress, g.target, g.unit);
}

/** 0 to 1 for a progress bar, or null when the goal has no finish line. */
export function goalFraction(g: Progress): number | null {
  if (g.kind === 'DONE') return g.completed_at ? 1 : 0;
  if (g.target === null || g.target === 0) return null;
  return Math.min(1, Math.max(0, (g.kind === 'HABIT' ? g.week_progress : g.progress) / g.target));
}

/** A Times habit up to this many a week is drawn as one box per time. */
export const MAX_BOXES = 7;

export type WeekBreakdown = {kind: 'boxes'; filled: number; total: number} | {kind: 'bar'; fraction: number};

/**
 * One week of a habit, from the target in force that week (never stored, so a changed target just works): a Times
 * habit of 7 or less is one box per time (☑☐☐); anything larger, or in another unit, is a bar.
 */
export function weekBreakdown(logged: number, target: number, unit: string | null | undefined): WeekBreakdown {
  if (unitOf(unit).unit === 'TIMES' && target >= 1 && target <= MAX_BOXES) {
    return {kind: 'boxes', filled: Math.min(Math.max(logged, 0), target), total: target};
  }
  return {kind: 'bar', fraction: target > 0 ? Math.min(1, Math.max(0, logged / target)) : 0};
}

/** The one-tap log: what it adds (stored amount) and its button text ("+1 time", "+15 min", "+1 mi", "+10 pages"). */
export function quickLog(unit: string | null | undefined): {amount: number; label: string} {
  const info = unitOf(unit);
  const amount = info.quick * info.scale;
  return {amount, label: '+' + formatAmount(amount, info.unit)};
}

export type DueChip = {label: string; tone: 'neutral' | 'warning' | 'quiet'};

const DAY = 86_400_000;
const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY;

/**
 * The deadline chip: "Due Wed" within the coming week, "Due Dec 14" further out, amber "Due today" on the last day,
 * and a quiet "Past due" after. None for a goal without a deadline, or one that's finished.
 */
export function dueChip(dueOn: string | null, today: string, done = false): DueChip | null {
  const due = (dueOn ?? '').slice(0, 10);
  if (!due || done) return null;
  const days = dayNumber(due) - dayNumber(today);
  if (days < 0) return {label: 'Past due', tone: 'quiet'};
  if (days === 0) return {label: 'Due today', tone: 'warning'};
  if (days < 7) return {label: 'Due ' + calendarDay(due, {weekday: 'short'}), tone: 'neutral'};
  return {label: 'Due ' + calendarDay(due), tone: 'neutral'};
}

/** A goal's optional icon: emoji only (joined, toned and flag emoji included), no words. Same rule as the server. */
export function isEmojiIcon(text: string): boolean {
  return /^(?:\p{Emoji}|\p{Emoji_Component})+$/u.test(text) && /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(text);
}
