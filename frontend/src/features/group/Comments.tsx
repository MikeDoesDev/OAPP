import {useId, useState, type FormEvent} from 'react';
import {ChevronDown} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {FeedItem} from '@/features/group/api';
import {CheerChip} from '@/features/group/Reactions';
import {Avatar} from '@/features/me/Profile';
import {relativeTime} from '@/lib/format';
import {Link} from '@/lib/router';

const firstName = (name: string) => name.split(' ')[0];

/**
 * The comments on a goal, folded to "2 comments" and the newest one in one line (T30). Tap to open the thread, cheer
 * a comment and reply.
 */
export function CommentThread({comments, goalTitle, memberId, onCheer, onReply}: {
  /** Oldest first. */
  comments: FeedItem[];
  goalTitle: string;
  memberId: string;
  onCheer: (comment: FeedItem) => void;
  /** Resolves true once the reply is saved. */
  onReply: (body: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const threadId = useId();
  const inputId = useId();
  const newest = comments[comments.length - 1];
  const who = (c: FeedItem) => (c.member_id === memberId ? 'You' : c.display_name);

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    setBusy(true);
    if (await onReply(draft.trim())) setDraft('');
    setBusy(false);
  }

  return (
    <div className="comments">
      <button type="button" className="comments-fold" aria-expanded={open} aria-controls={threadId} onClick={() => setOpen(!open)}>
        <span className="comments-count">
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          <ChevronDown size={16} aria-hidden="true" className="comments-chevron" />
        </span>
        {!open && (
          <span className="comments-latest">
            <strong>{newest.member_id === memberId ? 'You' : firstName(newest.display_name)}</strong> {newest.body}
          </span>
        )}
      </button>
      {open && (
        <div id={threadId} className="comments-thread">
          <ol className="comment-list">
            {comments.map((c) => (
              <li key={c.id} className="comment">
                <Avatar member={{id: c.member_id, display_name: c.display_name, has_photo: c.has_photo, photo_revision: c.photo_revision}} size={28} />
                <div className="comment-body">
                  <p>
                    <Link to={'/members/' + c.member_id} className="activity-name"><strong>{who(c)}</strong></Link> {c.body}
                  </p>
                  <p className="muted small">{relativeTime(c.created_at)}</p>
                </div>
                <CheerChip count={c.cheers} mine={c.cheered} name={c.display_name} onToggle={() => onCheer(c)} />
              </li>
            ))}
          </ol>
          <form className="comment-reply" onSubmit={reply}>
            <label className="sr-only" htmlFor={inputId}>Comment on {goalTitle}</label>
            <input id={inputId} maxLength={1000} placeholder="Add a comment…" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <Button variant="secondary" disabled={busy || !draft.trim()}>Reply</Button>
          </form>
        </div>
      )}
    </div>
  );
}
