import {useState, type FormEvent} from 'react';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {useLiveQuery, ONCE} from '@/lib/useLiveQuery';
import {dateOnly} from '@/lib/format';
import {communityApi, type CommunitySummary, type DocumentLink, type Post} from './api';

type FormProps = {done: () => void; cancel: () => void};
function useSave(done: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return {
    error,
    busy,
    save: async (work: () => Promise<unknown>) => {
      setBusy(true);
      setError('');
      try {
        await work();
        done();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}
function Actions({busy, error, cancel, label = 'Save'}: {busy: boolean; error: string; cancel: () => void; label?: string}) {
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="community-actions">
        <Button disabled={busy}>{busy ? 'Saving…' : label}</Button>
        <Button type="button" variant="secondary" onClick={cancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </>
  );
}
export function PostForm({post, done, cancel}: FormProps & {post?: Post}) {
  const state = useSave(done);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void state.save(() =>
      communityApi.savePost({title: String(data.get('title')), body: String(data.get('body')), pinned: data.has('pinned')}, post?.id),
    );
  };
  return (
    <form onSubmit={submit} className="community-form" aria-label={post ? 'Edit post' : 'New post'}>
      <Field label="Title">
        <input name="title" required maxLength={160} defaultValue={post?.title} />
      </Field>
      <Field label="Post">
        <textarea name="body" required maxLength={10000} rows={5} defaultValue={post?.body} />
      </Field>
      <label className="community-check">
        <input type="checkbox" name="pinned" defaultChecked={post?.pinned} />
        Pin to the top
      </label>
      <Actions {...state} cancel={cancel} />
    </form>
  );
}
export function DocumentForm({document, done, cancel}: FormProps & {document?: DocumentLink}) {
  const state = useSave(done);
  const positions = useLiveQuery<Array<{key: string; title: string}>>('/api/officer/positions', ONCE);
  return (
    <form
      className="community-form"
      aria-label="Document link"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void state.save(() =>
          communityApi.saveDocument(
            {
              title: String(data.get('title')),
              category: String(data.get('category')),
              url: String(data.get('url')),
              description: String(data.get('description') ?? '').trim() || null,
              pinned: data.get('pinned') === 'on',
              audience: data.get('audience') === 'officers' ? 'officers' : 'members',
              stewardPosition: String(data.get('steward') ?? '') || null,
              reviewedOn: String(data.get('reviewedOn') ?? '') || null,
            },
            document?.id,
          ),
        );
      }}
    >
      <Field label="Title">
        <input name="title" required maxLength={160} defaultValue={document?.title} />
      </Field>
      <Field label="Category">
        <input name="category" required maxLength={80} defaultValue={document?.category} />
      </Field>
      <Field label="Link" hint="A complete http or https link. Access to the linked file is managed by its owner.">
        <input type="url" name="url" required maxLength={2000} defaultValue={document?.url} />
      </Field>
      <Field label="Description" optional hint="One line on what it is and when to use it.">
        <input name="description" maxLength={300} defaultValue={document?.description ?? ''} />
      </Field>
      <Field label="Who can see it">
        <select name="audience" defaultValue={document?.audience ?? 'members'}>
          <option value="members">Every member</option>
          <option value="officers">Officers only</option>
        </select>
      </Field>
      <Field label="Looked after by" optional hint="A position, so it stays looked after when officers change.">
        {/* The list loads after the form opens; until then offer the current choice, so it can't be cleared by accident. */}
        <select name="steward" key={positions.data ? 'loaded' : 'loading'} defaultValue={document?.steward_position ?? ''}>
          <option value="">No one yet</option>
          {(Array.isArray(positions.data)
            ? positions.data
            : document?.steward_position ? [{key: document.steward_position, title: document.steward_title ?? document.steward_position}] : []
          ).map((p) => (
            <option key={p.key} value={p.key}>{p.title}</option>
          ))}
        </select>
      </Field>
      <Field label="Last checked" optional hint="When someone last made sure it's current.">
        <input type="date" name="reviewedOn" defaultValue={dateOnly(document?.reviewed_on)} />
      </Field>
      <label className="checkbox-label">
        <input type="checkbox" name="pinned" defaultChecked={!!document?.pinned} />
        Pin as an essential (shown first)
      </label>
      <Actions {...state} cancel={cancel} />
    </form>
  );
}
const localTime = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export function PollForm({summary, done, cancel}: FormProps & {summary: CommunitySummary}) {
  const state = useSave(done);
  const [amendment, setAmendment] = useState(false);
  return (
    <form
      className="community-form"
      aria-label="New poll"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void state.save(() =>
          communityApi.createPoll({
            question: String(data.get('question')),
            options: String(data.get('options') ?? '')
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
            opensAt: new Date(String(data.get('opensAt'))).toISOString(),
            closesAt: new Date(String(data.get('closesAt'))).toISOString(),
            anonymous: data.has('anonymous'),
            hideUntilClose: data.has('hidden'),
            amendment,
            threshold: amendment ? Number(data.get('threshold')) : null,
          }),
        );
      }}
    >
      <Field label="Question">
        <input name="question" required maxLength={300} />
      </Field>
      <label className="community-check">
        <input type="checkbox" checked={amendment} onChange={(e) => setAmendment(e.target.checked)} />
        Amendment vote (Yes / No)
      </label>
      {amendment ? (
        <Field label="Percent needed to pass" hint="Yes votes divided by all votes cast. No votes means no outcome.">
          <input type="number" name="threshold" min={50} max={100} required defaultValue={summary.defaultThreshold} />
        </Field>
      ) : (
        <Field label="Options" hint="2–10 distinct options, one per line.">
          <textarea name="options" required rows={4} />
        </Field>
      )}
      <Field label="Opens" hint="Your local time">
        <input type="datetime-local" name="opensAt" required defaultValue={localTime(new Date())} />
      </Field>
      <Field label="Closes" hint="Your local time">
        <input type="datetime-local" name="closesAt" required defaultValue={localTime(new Date(Date.now() + 86400000))} />
      </Field>
      <label className="community-check">
        <input type="checkbox" name="anonymous" defaultChecked={summary.defaultAnonymous} />
        Anonymous to members and officers in the app
      </label>
      <p className="muted small">The database retains member identifiers to enforce one vote per member.</p>
      <label className="community-check">
        <input type="checkbox" name="hidden" defaultChecked />
        Hide results until close
      </label>
      <p className="muted small">Members get one final vote. Poll choices and rules cannot be changed after publishing.</p>
      <Actions {...state} cancel={cancel} label="Publish poll" />
    </form>
  );
}
