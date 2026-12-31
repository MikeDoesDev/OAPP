import type {EarlierGoal, GroupGoal} from '@/features/group/api';
import {addDays, calendarDay} from '@/lib/format';
import {formatProgress, formatSoFar, formatTally} from '@/lib/units';

/* What the weekly goals show, as plain functions (T42): boxes, the week's progress, the due chip and past goals. */

/** The most boxes a goal can have; the server has the same limit (GoalService.MAX_BOXES). */
export const MAX_BOXES = 14;

/** A week's progress, counting boxes, not goals: "7 of 10 done". */
export function weekProgress(goals: Array<Pick<GroupGoal, 'target' | 'boxes'>>): {done: number; total: number} {
  return goals.reduce((sum, g) => ({done: sum.done + g.boxes.length, total: sum.total + g.target}), {done: 0, total: 0});
}

/** A goal with one box ticked or unticked. Doing it twice changes nothing. */
export function withBox<G extends Pick<GroupGoal, 'boxes'>>(goal: G, box: number, on: boolean): G {
  const others = goal.boxes.filter((b) => b !== box);
  return {...goal, boxes: on ? [...others, box].sort((a, b) => a - b) : others};
}

export type DueChip = {label: string; tone: 'neutral' | 'warning' | 'quiet'};

/**
 * The due day of a "Done by" goal: "Due Thu", amber "Due today", and a quiet "Was due Tue" after it (it can still be
 * ticked until Sunday). None once it's done, or for a goal without a day.
 */
export function dueChip(dueOn: string | null, today: string, done: boolean): DueChip | null {
  if (!dueOn || done) return null;
  if (dueOn === today) return {label: 'Due today', tone: 'warning'};
  const day = calendarDay(dueOn, {weekday: 'short'});
  return dueOn < today ? {label: 'Was due ' + day, tone: 'quiet'} : {label: 'Due ' + day, tone: 'neutral'};
}

export type DayOption = {value: number; label: string; past: boolean};

/** The days a goal can be due, Monday (1) to Sunday (7) of the week; today is marked. */
export function dueDays(weekOf: string, today: string): DayOption[] {
  return Array.from({length: 7}, (_, i) => {
    const day = addDays(weekOf, i);
    const name = calendarDay(day, {weekday: 'long'});
    return {value: i + 1, label: day === today ? `${name} (today)` : name, past: day < today};
  });
}

/** The weekday of a due date in its week, 1 (Monday) to 7 (Sunday). */
export function dueDayOf(weekOf: string, dueOn: string): number {
  return Array.from({length: 7}, (_, i) => addDays(weekOf, i)).indexOf(dueOn) + 1;
}

/** How a goal from before weekly goals ended up, in the words it used then: "9 logged, 4 a week", "90 of 300 pages", "Done". */
export function earlierResult(g: Pick<EarlierGoal, 'kind' | 'unit' | 'target' | 'progress' | 'completed_at'>): string {
  if (g.kind === 'DONE') return g.completed_at ? 'Done' : 'Not done';
  if (g.kind === 'HABIT') return `${formatTally(g.progress, g.unit)} logged` + (g.target === null ? '' : `, ${formatTally(g.target, g.unit)} a week`);
  return g.target === null ? formatSoFar(g.progress, g.unit) : formatProgress(g.progress, g.target, g.unit);
}

/** A goal's optional icon: emoji only (joined, toned and flag emoji included), no words. Same rule as the server. */
export function isEmojiIcon(text: string): boolean {
  return /^(?:\p{Emoji}|\p{Emoji_Component})+$/u.test(text) && /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(text);
}
