import {useState} from 'react';
import {PageHeader, TabLinks, Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {calendarDay, formatTime} from '@/lib/format';
import {communityApi, communityBase, type CommunitySummary, type Post, type Poll, type DocumentLink, type Reaction} from './api';
import {PostForm, PollForm, DocumentForm} from './CommunityForms';
import {CopyForSlack} from '@/lib/slack';
import {SlackLinksSettings} from './SlackLinksSettings';
import {PollCard} from './PollCard';
import {Replies, type Removal} from './Replies';
import './community.css';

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
  const summary = useLiveQuery<CommunitySummary>(communityBase + '/summary', CALM);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const endpoint = tab === 'bulletin' ? 'posts' : tab === 'docs' ? 'documents' : 'polls';
  const query = useLiveQuery<Array<Post | Poll | DocumentLink>>(`${communityBase}/${endpoint}?offset=${offset}&search=${encodeURIComponent(search)}`, CALM);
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
  /** A small change to one post (a reaction, marking read), shown at once; a refusal puts it back. */
  async function quick(id: string, update: (post: Post) => Post, work: () => Promise<unknown>, message: string) {
    setError('');
    try {
      await query.optimistic((list) => list.map((row) => (row.id === id ? update(row as Post) : row)), work);
      summary.refresh();
      toast.success(message);
    } catch (e) {
      setError((e as Error).message);
    }
  }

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
                    variant="secondary"
                    aria-pressed={!!existing?.mine}
                    disabled={busy}
                    onClick={() => {
                      const choice = existing?.mine ? 'none' : reaction;
                      void quick(post.id, (p) => withReaction(p, choice), () => communityApi.react(post.id, choice), 'Reaction saved');
                    }}
                  >
                    {reaction === 'like' ? 'Like' : reaction === 'celebrate' ? 'Celebrate' : 'Thanks'} ({existing?.count ?? 0})
                  </Button>
                );
              })}
              {post.unread && (
                <Button variant="quiet" disabled={busy} onClick={() => void quick(post.id, (p) => ({...p, unread: false}), () => communityApi.read(post.id), 'Marked as read')}>
                  Mark as read
                </Button>
              )}
              {summary.data?.officer && (
                <>
                  <Button variant="quiet" onClick={() => setEditing(post)}>
                    Edit post
                  </Button>
                  <Button variant="quiet" onClick={() => setRemoving({kind: 'posts', id: post.id})}>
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
                <Button variant="secondary" disabled={busy} onClick={() => void act(() => communityApi.resolveReports(doc.id), 'Marked fixed')}>
                  Mark fixed
                </Button>
              </div>
            )}
            <div className="community-actions">
              <CopyForSlack text={`*${doc.title}*${doc.description ? ` · ${doc.description}` : ''}\n${doc.url}`} />
              <Button variant="quiet" onClick={() => setReporting(doc)}>
                Report a problem<span className="sr-only"> with {doc.title}</span>
              </Button>
            </div>
            {summary.data?.officer && (
              <div className="community-actions">
                <Button variant="secondary" onClick={() => setEditing(doc)}>
                  Edit link
                </Button>
                <Button variant="quiet" onClick={() => setRemoving({kind: 'documents', id: doc.id})}>
                  Remove link
                </Button>
              </div>
            )}
          </article>
        ))}
      {tab !== 'docs' && (
        <nav className="community-actions" aria-label="Content pages">
          <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset((v) => Math.max(0, v - 20))}>
            Previous page
          </Button>
          <span>Page {offset / 20 + 1}</span>
          <Button variant="secondary" disabled={rows.length < 20} onClick={() => setOffset((v) => v + 20)}>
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
              <Button type="button" variant="secondary" onClick={() => setReporting(null)}>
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

/** A post with your one reaction set to `choice` ('none' takes yours away), as the server will count it. */
function withReaction(post: Post, choice: Reaction): Post {
  const counted = (post.reactions ?? []).map((r) => (r.mine ? {...r, count: r.count - 1, mine: false} : r));
  if (choice === 'none') return {...post, reactions: counted.filter((r) => r.count > 0)};
  const has = counted.some((r) => r.reaction === choice);
  const reactions = has
    ? counted.map((r) => (r.reaction === choice ? {...r, count: r.count + 1, mine: true} : r))
    : [...counted, {reaction: choice, count: 1, mine: true}];
  return {...post, reactions: reactions.filter((r) => r.count > 0)};
}
