import {useState, type FormEvent} from 'react';
import {PageHeader, TabLinks, Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {api} from '@/lib/api';
import {calendarDay, formatTime} from '@/lib/format';
import {communityApi, communityBase, type CommunitySummary, type Post, type Poll, type DocumentLink, type Reply} from './api';
import {PostForm, PollForm, DocumentForm} from './CommunityForms';
import {CopyForSlack} from '@/lib/slack';
import {SlackLinksSettings} from './SlackLinksSettings';
import './community.css';

type Removal = {kind: 'posts' | 'replies' | 'documents'; id: string};
export function CommunityPage({path}: {path: string}) {
  const tab = path.endsWith('/polls') ? 'polls' : path.endsWith('/docs') ? 'docs' : 'bulletin';
  return (
    <>
      <PageHeader
        title={tab === 'bulletin' ? 'Bulletin' : tab === 'polls' ? 'Polls' : 'Documents'}
        description="For One Army members."
        back={{to: '/more', label: 'More'}}
      />
      <TabLinks
        label="Community sections"
        tabs={['bulletin', 'polls', 'docs'].map((t) => ({
          to: '/more/' + t,
          label: t === 'docs' ? 'Documents' : t === 'polls' ? 'Polls' : 'Bulletin',
          active: t === tab,
        }))}
      />
      <CommunityContent key={tab} tab={tab} />
    </>
  );
}

function CommunityContent({tab}: {tab: 'bulletin' | 'polls' | 'docs'}) {
  const summary = useLiveQuery<CommunitySummary>(communityBase + '/summary');
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const endpoint = tab === 'bulletin' ? 'posts' : tab === 'docs' ? 'documents' : 'polls';
  const query = useLiveQuery<Array<Post | Poll | DocumentLink>>(`${communityBase}/${endpoint}?offset=${offset}&search=${encodeURIComponent(search)}`);
  const rows = Array.isArray(query.data) ? query.data : [];
  const [editing, setEditing] = useState<Post | DocumentLink | 'new' | null>(null);
  const [removing, setRemoving] = useState<Removal | null>(null);
  const [reporting, setReporting] = useState<DocumentLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const refresh = () => {
    query.refresh();
    summary.refresh();
  };
  async function act(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      refresh();
      toast.success(message);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const saved = () => {
    setEditing(null);
    refresh();
    toast.success(tab === 'polls' ? 'Poll published' : 'Saved');
  };
  return (
    <div className="community-content">
      <div className="community-actions">
        {tab === 'bulletin' && (summary.data?.unread ?? 0) > 0 && (
          <Badge tone="info">
            {summary.data!.unread} unread {summary.data!.unread === 1 ? 'post' : 'posts'}
          </Badge>
        )}
        {summary.data?.officer && (
          <Button onClick={() => setEditing('new')}>{tab === 'bulletin' ? 'New post' : tab === 'polls' ? 'New poll' : 'Add document link'}</Button>
        )}
      </div>
      {tab === 'docs' && (
        <Field label="Search documents">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
      )}
      {(error || query.error || summary.error) && <ErrorMessage message={error || query.error || summary.error} />}
      {!query.data && !query.error && <SkeletonRows count={3} />}
      {query.data && !rows.length && (
        <EmptyState
          title={offset ? 'No more results' : tab === 'bulletin' ? 'No posts yet' : tab === 'polls' ? 'No polls yet' : 'No matching documents'}
        >
          Officers can add content here.
        </EmptyState>
      )}
      {tab === 'bulletin' &&
        (rows as Post[]).map((post) => (
          <article className="panel community-card" key={post.id} aria-label={post.title}>
            <div className="community-actions">
              {post.pinned && <Badge>Pinned</Badge>}
              {post.unread && <Badge tone="info">Unread</Badge>}
            </div>
            <h2>{post.title}</h2>
            <p className="muted small">
              {post.author} · {formatTime(post.created_at)}
            </p>
            <p className="community-body">{post.body}</p>
            <div className="community-actions">
              {(['like', 'celebrate', 'thanks'] as const).map((reaction) => {
                const existing = post.reactions?.find((r) => r.reaction === reaction);
                return (
                  <Button
                    key={reaction}
                    variant="outline"
                    aria-pressed={!!existing?.mine}
                    disabled={busy}
                    onClick={() => void act(() => communityApi.react(post.id, existing?.mine ? 'none' : reaction), 'Reaction saved')}
                  >
                    {reaction === 'like' ? 'Like' : reaction === 'celebrate' ? 'Celebrate' : 'Thanks'} ({existing?.count ?? 0})
                  </Button>
                );
              })}
              {post.unread && (
                <Button variant="ghost" disabled={busy} onClick={() => void act(() => communityApi.read(post.id), 'Marked as read')}>
                  Mark as read
                </Button>
              )}
              {summary.data?.officer && (
                <>
                  <Button variant="ghost" onClick={() => setEditing(post)}>
                    Edit post
                  </Button>
                  <Button variant="ghost" onClick={() => setRemoving({kind: 'posts', id: post.id})}>
                    Remove post
                  </Button>
                </>
              )}
            </div>
            <Replies post={post} memberId={summary.data?.memberId} officer={!!summary.data?.officer} removing={setRemoving} act={act} busy={busy} />
          </article>
        ))}
      {tab === 'polls' && (rows as Poll[]).map((poll) => <PollCard key={poll.id} poll={poll} busy={busy} act={act} />)}
      {tab === 'docs' &&
        (rows as DocumentLink[]).map((doc) => (
          <article className={'panel community-card' + (doc.pinned ? ' doc-pinned' : '')} key={doc.id}>
            <h2>
              <a href={/^https?:\/\//i.test(doc.url) ? doc.url : undefined} target="_blank" rel="noopener noreferrer">
                {doc.title}
              </a>
            </h2>
            <div className="community-actions">
              {doc.pinned && <Badge tone="brand">Essential</Badge>}
              {doc.audience === 'officers' && <Badge tone="info">Officers only</Badge>}
              <span className="muted small">{doc.category}</span>
            </div>
            {doc.description && <p>{doc.description}</p>}
            {(doc.steward_title || doc.reviewed_on) && (
              <p className="muted small">
                {doc.steward_title ? `Looked after by ${doc.steward_title}` : ''}
                {doc.steward_title && doc.reviewed_on ? ' · ' : ''}
                {doc.reviewed_on ? `Last checked ${calendarDay(doc.reviewed_on, {month: 'short', day: 'numeric', year: 'numeric'})}` : ''}
              </p>
            )}
            {summary.data?.officer && (doc.reports?.length ?? 0) > 0 && (
              <div className="notice doc-reports" role="note">
                <strong>{doc.reports!.length} open {doc.reports!.length === 1 ? 'report' : 'reports'}</strong>
                <ul>
                  {doc.reports!.map((r) => (
                    <li key={r.id}>“{r.note}” · {r.reported_by}, {formatTime(r.created_at)}</li>
                  ))}
                </ul>
                <Button variant="outline" disabled={busy} onClick={() => void act(() => communityApi.resolveReports(doc.id), 'Marked fixed')}>
                  Mark fixed
                </Button>
              </div>
            )}
            <div className="community-actions">
              <CopyForSlack text={`*${doc.title}*${doc.description ? ` · ${doc.description}` : ''}\n${doc.url}`} />
              <Button variant="ghost" onClick={() => setReporting(doc)}>
                Report a problem<span className="sr-only"> with {doc.title}</span>
              </Button>
            </div>
            {summary.data?.officer && (
              <div className="community-actions">
                <Button variant="outline" onClick={() => setEditing(doc)}>
                  Edit link
                </Button>
                <Button variant="ghost" onClick={() => setRemoving({kind: 'documents', id: doc.id})}>
                  Remove link
                </Button>
              </div>
            )}
          </article>
        ))}
      {tab !== 'docs' && (
        <nav className="community-actions" aria-label="Content pages">
          <Button variant="outline" disabled={offset === 0} onClick={() => setOffset((v) => Math.max(0, v - 20))}>
            Previous page
          </Button>
          <span>Page {offset / 20 + 1}</span>
          <Button variant="outline" disabled={rows.length < 20} onClick={() => setOffset((v) => v + 20)}>
            Next page
          </Button>
        </nav>
      )}
      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={tab === 'bulletin' ? (editing === 'new' ? 'New post' : 'Edit post') : tab === 'polls' ? 'New poll' : 'Document link'}
        >
          {tab === 'bulletin' ? (
            <PostForm post={editing === 'new' ? undefined : (editing as Post)} done={saved} cancel={() => setEditing(null)} />
          ) : tab === 'polls' && summary.data ? (
            <PollForm summary={summary.data} done={saved} cancel={() => setEditing(null)} />
          ) : (
            <DocumentForm document={editing === 'new' ? undefined : (editing as DocumentLink)} done={saved} cancel={() => setEditing(null)} />
          )}
        </Sheet>
      )}
      {tab === 'docs' && summary.data?.officer && <SlackLinksSettings />}
      {reporting && (
        <Sheet open onClose={() => setReporting(null)} title="Report a problem" description={reporting.title}>
          <form
            className="community-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get('note'));
              if (await act(() => communityApi.reportDocument(reporting.id, note), 'Thanks. Officers will take a look.')) setReporting(null);
            }}
          >
            <Field label="What's wrong?" hint="For example: the link is broken, it asks for access, or it's out of date.">
              <textarea name="note" required maxLength={500} rows={3} />
            </Field>
            <div className="community-actions">
              <Button type="button" variant="outline" onClick={() => setReporting(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>Send report</Button>
            </div>
          </form>
        </Sheet>
      )}
      {removing && (
        <Sheet open onClose={() => setRemoving(null)} title="Remove content">
          <form
            className="community-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const reason = String(new FormData(e.currentTarget).get('reason'));
              if (await act(() => communityApi.remove(removing.kind, removing.id, reason), 'Removed')) setRemoving(null);
            }}
          >
            <p>This action is recorded in officer audit history.</p>
            <Field label="Removal reason">
              <textarea name="reason" required maxLength={500} />
            </Field>
            {error && <ErrorMessage message={error} />}
            <Button disabled={busy}>Remove</Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

type Act = (work: () => Promise<unknown>, message: string) => Promise<boolean>;
function Replies({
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
  const live = useLiveQuery<Reply[]>(offset ? `${communityBase}/posts/${post.id}/replies?offset=${offset}` : null);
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
              <Button variant="ghost" onClick={() => removing({kind: 'replies', id: reply.id})}>
                Remove reply
              </Button>
            )}
          </li>
        ))}
      </ul>
      {(offset > 0 || replies.length === 20) && (
        <div className="community-actions">
          <Button variant="outline" disabled={!offset} onClick={() => setOffset((v) => Math.max(0, v - 20))}>
            Earlier replies
          </Button>
          <Button variant="outline" disabled={replies.length < 20} onClick={() => setOffset((v) => v + 20)}>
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

function PollCard({poll, busy, act}: {poll: Poll; busy: boolean; act: Act}) {
  const [choice, setChoice] = useState('');
  return (
    <article className="panel community-card" aria-label={poll.question}>
      <h2>{poll.question}</h2>
      <div className="community-actions">
        <Badge tone={poll.status === 'open' ? 'info' : 'neutral'}>{poll.status === 'open' ? 'Open' : poll.status === 'closed' ? 'Closed' : 'Opens soon'}</Badge>
        {/* A tally is not an adopted amendment: adoption is ratified outside the app (docs/decisions.md D4). */}
        {poll.outcome === 'passed' && <Badge tone="success">Reached {poll.threshold}%</Badge>}
        {poll.outcome === 'not_passed' && <Badge tone="danger">Below {poll.threshold}%</Badge>}
        <Badge>{poll.anonymous ? 'Anonymous results' : 'Named results'}</Badge>
      </div>
      <p className="muted small">
        Opens {formatTime(poll.opens_at)} · Closes {formatTime(poll.closes_at)}
      </p>
      {poll.threshold != null && (
        <p>
          Amendment vote: needs {poll.threshold}% Yes of the votes cast.
          {poll.outcome === 'no_votes' ? ' No votes were cast.' : ''}
          {poll.outcome === 'passed' ? ' Tally complete: the amendment takes effect only once it is ratified.' : ''}
        </p>
      )}
      {poll.voted ? (
        <p role="status">Your vote is recorded.</p>
      ) : (
        poll.status === 'open' && (
          <form
            className="community-form"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => communityApi.vote(poll.id, choice), 'Vote recorded');
            }}
          >
            <fieldset>
              <legend>Choose one option. Your vote is final.</legend>
              {poll.options.map((o) => (
                <label className="community-check" key={o.id}>
                  <input type="radio" required name={'vote-' + poll.id} value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} />
                  {o.label}
                </label>
              ))}
            </fieldset>
            <Button disabled={busy || !choice}>Submit vote</Button>
          </form>
        )
      )}
      {poll.resultsVisible ? (
        <div>
          <h3>Results · {poll.total ?? 0} votes</h3>
          <ul className="poll-results">
            {poll.options.map((o) => {
              const share = poll.total ? Math.round(((o.count ?? 0) / poll.total) * 100) : 0;
              return (
                <li key={o.id}>
                  <p className="poll-result-line">
                    <strong>{o.label}</strong>
                    <span>
                      {o.count ?? 0} · {share}%
                    </span>
                  </p>
                  <span className="poll-bar" aria-hidden="true">
                    <span style={{width: `${share}%`}} />
                  </span>
                  {o.voters && <p className="muted small">{o.voters.map((v) => v.name).join(', ') || 'No votes'}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="muted">Results are hidden until this poll closes.</p>
      )}
    </article>
  );
}
