import {useState, type FormEvent} from 'react';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {Avatar} from '@/features/me/Profile';
import {api} from '@/lib/api';
import {relativeTime} from '@/lib/format';
import {Link} from '@/lib/router';

export const REACTIONS = ['👍', '❤️', '🔥', '💪', '😂'] as const;
export type GroupPost = {
  id: string;
  member_id: string;
  display_name: string;
  has_photo: boolean;
  photo_revision?: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  mine: boolean;
  reactions: Array<{emoji: string; count: number; mine: boolean; names: string[]}>;
};

export const postPaths = {list: (semester: string) => `/api/group/${semester}/posts`};

/** "Post to your group" at the top of Activity (docs/mobile-ux-plan.md item 4). Only your group sees it. */
export function PostComposer({semester, onPosted}: {semester: string; onPosted: () => void}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.post(postPaths.list(semester), {body: text});
      setText('');
      toast.success('Posted to your group');
      onPosted();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="post-composer" onSubmit={submit} aria-label="Post to your group">
      <label className="sr-only" htmlFor="group-post">Message to your group</label>
      <textarea id="group-post" rows={2} maxLength={1000} placeholder="Say something to your group…" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="post-composer-foot">
        <span className="muted small">Only your group sees this.</span>
        <Button disabled={busy || !text.trim()}>Post</Button>
      </div>
    </form>
  );
}

/** Adds or removes your reaction on one post, as the server will (an optimistic update before it answers). */
export function withReaction(posts: GroupPost[], id: string, emoji: string, on: boolean): GroupPost[] {
  return posts.map((post) => {
    if (post.id !== id) return post;
    const others = post.reactions.filter((r) => r.emoji !== emoji);
    const was = post.reactions.find((r) => r.emoji === emoji);
    if (!was && !on) return post;
    const count = (was?.count ?? 0) + (on === !!was?.mine ? 0 : on ? 1 : -1);
    const now = {emoji, count, mine: on, names: was?.names ?? []};
    return {...post, reactions: count > 0 ? (was ? post.reactions.map((r) => (r.emoji === emoji ? now : r)) : [...others, now]) : others};
  });
}

/**
 * One post with its reactions. Tapping a reaction adds or removes yours, shown at once (`optimistic`, the feed's
 * useLiveQuery); its label lists who reacted.
 */
export function PostItem({post, onChange, optimistic}: {
  post: GroupPost;
  onChange: () => void;
  optimistic: (update: (posts: GroupPost[]) => GroupPost[], save: () => Promise<unknown>) => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  async function run(work: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await work();
      if (done) toast.success(done);
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const react = (emoji: string, on: boolean) =>
    optimistic(
      (posts) => withReaction(posts, post.id, emoji, on),
      () => api.post(`/api/group/posts/${post.id}/react`, {emoji, on}),
    ).catch((e: Error) => toast.error(e.message));
  const unused = REACTIONS.filter((r) => !post.reactions.some((x) => x.emoji === r));

  return (
    <li className="activity-item activity-post">
      <Link to={'/members/' + post.member_id} className="activity-avatar" aria-hidden="true" tabIndex={-1}>
        <Avatar member={{id: post.member_id, display_name: post.display_name, has_photo: post.has_photo, photo_revision: post.photo_revision}} size={40} />
      </Link>
      <div className="activity-body">
        <p>
          <Link to={'/members/' + post.member_id} className="activity-name"><strong>{post.mine ? 'You' : post.display_name}</strong></Link>
        </p>
        {editing ? (
          <form
            className="post-edit"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => api.post(`/api/group/posts/${post.id}`, {body: draft}), 'Post updated').then(() => setEditing(false));
            }}
          >
            <label className="sr-only" htmlFor={'edit-' + post.id}>Edit your post</label>
            <textarea id={'edit-' + post.id} rows={2} maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="button-row">
              <Button disabled={busy || !draft.trim()}>Save</Button>
              <Button type="button" variant="quiet" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <p className="post-body">{post.body}</p>
        )}
        <p className="muted small">
          {relativeTime(post.created_at)}
          {post.edited_at ? ' · edited' : ''}
        </p>
        <div className="reactions" role="group" aria-label="Reactions">
          {post.reactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              className={'reaction' + (r.mine ? ' mine' : '')}
              aria-pressed={r.mine}
              disabled={busy}
              title={r.names.join(', ')}
              onClick={() => void react(r.emoji, !r.mine)}
            >
              <span aria-hidden="true">{r.emoji}</span> {r.count}
              <span className="sr-only"> reacted {r.emoji}: {r.names.join(', ')}. {r.mine ? 'Remove yours' : 'Add yours'}</span>
            </button>
          ))}
          {unused.length > 0 && (
            <button type="button" className="reaction add" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <span aria-hidden="true">＋</span><span className="sr-only">Add a reaction</span>
            </button>
          )}
          {picking && (
            <span className="reaction-picker">
              {unused.map((r) => (
                <button key={r} type="button" className="reaction" disabled={busy} onClick={() => { setPicking(false); void react(r, true); }}>
                  <span aria-hidden="true">{r}</span><span className="sr-only">React {r}</span>
                </button>
              ))}
            </span>
          )}
          {post.mine && !editing && (
            <span className="post-own-actions">
              <Button variant="quiet" onClick={() => { setDraft(post.body); setEditing(true); }}>Edit</Button>
              <Button
                variant="quiet"
                disabled={busy}
                onClick={async () => {
                  const yes = await confirm({title: 'Delete this post?', body: 'It disappears for everyone in your group.', confirmLabel: 'Delete', tone: 'danger'});
                  if (yes) void run(() => api.post(`/api/group/posts/${post.id}/delete`, {}), 'Post deleted');
                }}
              >
                Delete
              </Button>
            </span>
          )}
        </div>
        {post.reactions.length > 0 && (
          // Who reacted, readable on a phone (no hover there). Screen readers get it from each reaction's label.
          <p className="muted small reaction-names" aria-hidden="true">
            {post.reactions.map((r) => `${r.emoji} ${r.names.map((n) => n.split(' ')[0]).join(', ')}`).join(' · ')}
          </p>
        )}
      </div>
    </li>
  );
}
