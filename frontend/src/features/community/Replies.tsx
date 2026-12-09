import {useState, type FormEvent} from 'react';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ErrorMessage} from '@/components/ErrorMessage';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {communityApi, communityBase, type Post, type Reply} from './api';

/** What an officer or a reply's author asks to remove; the page asks for the reason. */
export type Removal = {kind: 'posts' | 'replies' | 'documents'; id: string};
/** Runs a change on the page, then refreshes it. Resolves to true on success. */
export type Act = (work: () => Promise<unknown>, message: string) => Promise<boolean>;
/** A bulletin post's replies, paged 20 at a time, with the reply form. */
export function Replies({
  post,
  memberId,
  officer,
  removing,
  act,
  busy,
}: {
  post: Post;
  memberId?: string;
  officer: boolean;
  removing: (r: Removal) => void;
  act: Act;
  busy: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const live = useLiveQuery<Reply[]>(offset ? `${communityBase}/posts/${post.id}/replies?offset=${offset}` : null, CALM);
  const replies = offset ? (Array.isArray(live.data) ? live.data : []) : (post.replies ?? []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get('reply'));
    if (await act(() => communityApi.reply(post.id, body), 'Reply posted')) {
      form.reset();
      setOffset(0);
      live.refresh();
    }
  }
  return (
    <div className="community-replies">
      <h3>Replies</h3>
      {live.error && <ErrorMessage message={live.error} />}
      <ul>
        {replies.map((reply) => (
          <li key={reply.id}>
            <strong>{reply.author}</strong>
            <p className="community-body">{reply.body}</p>
            {(officer || reply.author_id === memberId) && (
              <Button variant="quiet" onClick={() => removing({kind: 'replies', id: reply.id})}>
                Remove reply
              </Button>
            )}
          </li>
        ))}
      </ul>
      {(offset > 0 || replies.length === 20) && (
        <div className="community-actions">
          <Button variant="secondary" disabled={!offset} onClick={() => setOffset((v) => Math.max(0, v - 20))}>
            Earlier replies
          </Button>
          <Button variant="secondary" disabled={replies.length < 20} onClick={() => setOffset((v) => v + 20)}>
            Later replies
          </Button>
        </div>
      )}
      <form onSubmit={submit} className="community-form">
        <Field label={'Reply to ' + post.title}>
          <textarea name="reply" required maxLength={2000} rows={2} />
        </Field>
        <Button disabled={busy}>Post reply</Button>
      </form>
    </div>
  );
}
