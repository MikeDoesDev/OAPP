import {Heart, Trophy} from 'lucide-react';
import {useToast} from '@/components/feedback';
import {EmptyState, Section} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {cheerUpdate, type FeedItem, type GroupHome} from '@/features/group/api';
import {PostComposer, PostItem, postPaths, type GroupPost} from '@/features/group/GroupPosts';
import {useMarkPostsSeen} from '@/features/group/unread';
import {Avatar} from '@/features/me/Profile';
import {relativeTime} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/** What a feed entry says, e.g. "logged 2 on Read 3 books". */
function activityText(item: FeedItem): string {
  switch (item.kind) {
    case 'CREATED':
      return 'set a new goal:';
    case 'COMPLETED':
      return 'completed';
    case 'PROGRESS':
      if (item.goal_kind === 'DONE') return 'finished';
      return (item.delta ?? 0) < 0 ? `corrected progress (${item.delta}) on` : `logged ${item.delta ?? 1} on`;
    default:
      return 'commented on';
  }
}

/**
 * The group's shared space: posts from members (mobile-ux-plan item 4) and goal activity, newest first. Refreshes
 * itself every few seconds while open, so new posts appear without reloading.
 */
export function ActivityFeed({semester, feed, memberId, optimistic}: {
  semester: string;
  feed: FeedItem[];
  memberId: string;
  /** The Group page's optimistic update (useLiveQuery), so a cheer shows at once. */
  optimistic: (update: (home: GroupHome) => GroupHome, save: () => Promise<unknown>) => Promise<void>;
}) {
  const postsLive = useLiveQuery<GroupPost[]>(postPaths.list(semester), CALM);
  const posts = Array.isArray(postsLive.data) ? postsLive.data : [];
  // Opening Activity (and each newer post while it's open) clears the dot on the Group tab.
  useMarkPostsSeen(Array.isArray(postsLive.data) ? posts[0]?.id ?? 'none' : undefined);
  const toast = useToast();

  // Shown at once; a refusal puts it back and says why.
  function cheer(item: FeedItem) {
    const cheered = !item.cheered;
    const flip = (home: GroupHome): GroupHome => ({
      ...home,
      feed: home.feed?.map((f) => (f.id === item.id ? {...f, cheered, cheers: f.cheers + (cheered ? 1 : -1)} : f)),
    });
    optimistic(flip, () => cheerUpdate(item.id, cheered)).catch((e: Error) => toast.error(e.message));
  }

  type Entry = {kind: 'post'; at: string; post: GroupPost} | {kind: 'activity'; at: string; item: FeedItem};
  const entries: Entry[] = [
    ...posts.map((post): Entry => ({kind: 'post', at: post.created_at, post})),
    ...feed.map((item): Entry => ({kind: 'activity', at: item.created_at, item})),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (entries.length === 0)
    return (
      <>
      <Section title="Group activity">
        <PostComposer semester={semester} onPosted={postsLive.refresh} />
      </Section>
      <EmptyState
        icon={Trophy}
        title="No activity yet"
        action={
          <Button asChild>
            <Link to="/group">Set a goal</Link>
          </Button>
        }
      >
        When someone in your group posts, sets a goal, logs progress or leaves a comment, it shows up here.
      </EmptyState>
      </>
    );

  return (
    <Section title="Group activity">
      <PostComposer semester={semester} onPosted={postsLive.refresh} />
      <ol className="activity">
        {entries.map((entry) => entry.kind === 'post' ? (
          <PostItem key={'p' + entry.post.id} post={entry.post} onChange={postsLive.refresh} optimistic={postsLive.optimistic} />
        ) : ((item) => (
          <li key={item.id} className={'activity-item activity-' + item.kind.toLowerCase()}>
            <Link to={'/members/' + item.member_id} className="activity-avatar" aria-hidden="true" tabIndex={-1}>
              <Avatar member={{id: item.member_id, display_name: item.display_name, has_photo: item.has_photo, photo_revision: item.photo_revision}} size={40} />
            </Link>
            <div className="activity-body">
              <p>
                <Link to={'/members/' + item.member_id} className="activity-name"><strong>{item.member_id === memberId ? 'You' : item.display_name}</strong></Link>{' '}
                {activityText(item)} <strong>{item.goal_title}</strong>
                {item.kind === 'COMPLETED' && <Trophy size={15} aria-hidden="true" className="activity-trophy" />}
              </p>
              {item.body && <p className="activity-note">{item.body}</p>}
              <p className="muted small">
                {relativeTime(item.created_at)}
                {item.kind === 'PROGRESS' && item.goal_kind === 'COUNT' && item.goal_target !== null ? ` · now ${item.goal_progress} of ${item.goal_target}` : ''}
              </p>
            </div>
            <button
              type="button"
              className={'cheer' + (item.cheered ? ' cheered' : '')}
              aria-pressed={item.cheered}
              aria-label={`${item.cheered ? 'Remove your cheer' : 'Cheer'} for ${item.display_name}, ${item.cheers} so far`}
              onClick={() => cheer(item)}
            >
              <Heart size={18} aria-hidden="true" />
              <span aria-hidden="true">{item.cheers}</span>
            </button>
          </li>
        ))(entry.item))}
      </ol>
    </Section>
  );
}
