import type {FeedItem} from '@/features/group/api';
import {formatTally} from '@/lib/units';

/** One line of the Activity feed's goal activity, with the comments on that goal folded under it (T30). */
export type FeedEntry = {
  /** The entry shown: a goal update, or the newest comment when no update about that goal is in the feed. */
  item: FeedItem;
  /** Comments on the same goal, oldest first. Empty when there are none. */
  comments: FeedItem[];
};

/**
 * Folds comments under the newest update about the same goal, so the feed reads as updates with their threads.
 * Comments on a goal with no update left in the feed (the feed holds the newest 60) stay together as one entry,
 * placed at the newest comment. The feed comes newest first and keeps that order.
 */
export function foldComments(feed: FeedItem[]): FeedEntry[] {
  const byGoal = new Map<string, FeedItem[]>();
  for (const item of feed) {
    if (item.kind !== 'COMMENT') continue;
    byGoal.set(item.goal_id, [item, ...(byGoal.get(item.goal_id) ?? [])]);
  }
  const anchored = new Set<string>();
  const entries: FeedEntry[] = [];
  for (const item of feed) {
    if (item.kind !== 'COMMENT') {
      const first = !anchored.has(item.goal_id);
      anchored.add(item.goal_id);
      entries.push({item, comments: first ? byGoal.get(item.goal_id) ?? [] : []});
    }
  }
  for (const [goal, comments] of byGoal) {
    if (anchored.has(goal)) continue;
    const newest = comments[comments.length - 1];
    const at = entries.findIndex((e) => e.item.created_at < newest.created_at);
    entries.splice(at < 0 ? entries.length : at, 0, {item: newest, comments});
  }
  return entries;
}

/** What a feed entry says, e.g. "checked off Work out", or "logged 2 on Read 3 books" from before weekly goals. The Activity feed and the teammate sheet (T31) use it. */
export function activityText(item: FeedItem): string {
  switch (item.kind) {
    case 'CREATED':
      return 'set a new goal:';
    case 'COMPLETED':
      return 'completed';
    case 'PROGRESS':
      if (item.ticked) return 'checked off';
      if (item.goal_kind === 'DONE') return 'finished';
      return (item.delta ?? 0) < 0 ? `corrected progress (${formatTally(item.delta!, item.goal_unit)}) on` : `logged ${formatTally(item.delta ?? 1, item.goal_unit)} on`;
    default:
      return 'commented on';
  }
}
