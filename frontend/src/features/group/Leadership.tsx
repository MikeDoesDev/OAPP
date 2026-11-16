import {useState, type FormEvent} from 'react';
import {Camera, Plus, Target, UserPlus, Users} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, PageHeader, Section, SkeletonRows, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ChallengeBoard, PublishChallenge} from '@/features/group/Challenges';
import {ChallengeHistory, GroupProgress, LeadershipAudit} from '@/features/group/History';
import {api} from '@/lib/api';
import {calendarDay, relativeTime} from '@/lib/format';
import {Link} from '@/lib/router';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

type Goal = {
  id: string;
  member_id: string;
  display_name: string;
  title: string;
  target: number;
  progress: number;
  due_on: string;
};

type GroupData = {
  assigned: boolean;
  group?: {name: string};
  memberId?: string;
  members?: {display_name: string}[];
  goals?: Goal[];
  updates?: {id: string; title: string; display_name: string; body: string; created_at: string}[];
};

function goalStatus(g: Goal): {label: string; tone: Tone} {
  if (g.progress >= g.target) return {label: 'Completed', tone: 'success'};
  return g.progress ? {label: 'In progress', tone: 'info'} : {label: 'Not started', tone: 'neutral'};
}

/**
 * My Group: the member's accountability group, personal goals (private to the group), group activity and
 * weekly challenges. Leadership Officers also get the Leadership Portal at /group/portal.
 */
export function Leadership({semester, portal}: {semester: string; portal: boolean}) {
  const base = '/api/leadership/' + semester;
  const permission = useLiveQuery<{manager: boolean}>(base + '/access', ONCE);
  const mine = useLiveQuery<GroupData>(base + '/my-group');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [addingGoal, setAddingGoal] = useState(false);
  const [updating, setUpdating] = useState<Goal | null>(null);
  const manager = !!permission.data?.manager;
  const data = mine.data;

  /** Saves a change and refreshes the group. Returns '' on success, or the error message. */
  async function save(path: string, body: unknown, success: string): Promise<string> {
    setBusy(true);
    try {
      await api.post(path, body);
      mine.refresh();
      toast.success(success);
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  if (portal && manager)
    return (
      <>
        <PageHeader
          title="Leadership Portal"
          description="Manage group assignments and publish challenges. This view never shows any group's personal goals or photos."
          back={{to: '/group', label: 'My Group'}}
        />
        <Management semester={semester} />
        <ChallengeBoard semester={semester} memberId={data?.memberId} manager={manager} />
        <ChallengeHistory semester={semester} />
        <LeadershipAudit semester={semester} />
      </>
    );

  return (
    <>
      <PageHeader
        title="My Group"
        description="Personal goals are private to your group. Challenge scores never change attendance points."
        actions={
          manager && (
            <Button variant="outline" asChild>
              <Link to="/group/portal">Leadership Portal</Link>
            </Button>
          )
        }
      />
      {mine.error && <ErrorMessage message={mine.error} />}
      <GroupProgress semester={semester} />
      <ChallengeHistory semester={semester} />
      {!data && !mine.error && <SkeletonRows count={3} label="Loading your group" />}

      {data && !data.assigned && (
        <EmptyState icon={Users} title="No group assigned yet">
          Your Leadership Officer will assign your group for this semester. Challenges below still show how every group is doing.
        </EmptyState>
      )}

      {data?.assigned && (
        <>
          <section className="panel group-card" aria-labelledby="group-name">
            <div className="section-heading">
              <h2 id="group-name">{data.group?.name}</h2>
              <Button onClick={() => setAddingGoal(true)}>
                <Plus size={18} aria-hidden="true" />
                Add a personal goal
              </Button>
            </div>
            <ul className="group-members" aria-label="Group members">
              {data.members?.map((m) => <li key={m.display_name}>{m.display_name}</li>)}
            </ul>
          </section>

          <section aria-labelledby="goals-heading">
            <h2 id="goals-heading" className="list-heading">
              Personal goals
            </h2>
            {data.goals?.length === 0 && (
              <EmptyState icon={Target} title="No goals yet">
                Set one goal for the semester, like reading three books or training for a race. Only your group can see it and cheer you on.
              </EmptyState>
            )}
            {data.goals?.map((g) => {
              const own = g.member_id === data.memberId;
              const status = goalStatus(g);
              return (
                <article className="panel goal" key={g.id} aria-label={g.title}>
                  <div className="goal-head">
                    <div>
                      <h3>{g.title}</h3>
                      <p className="muted small">
                        {own ? 'Your goal' : g.display_name} · due {calendarDay(g.due_on)}
                      </p>
                    </div>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>
                  <p className="goal-progress">
                    <strong>
                      {g.progress} / {g.target}
                    </strong>
                  </p>
                  <progress value={Math.min(g.progress, g.target)} max={g.target} aria-label={'Progress on ' + g.title} />
                  {own && (
                    <Button variant="outline" onClick={() => setUpdating(g)}>
                      Update my progress
                    </Button>
                  )}
                  <Photos goal={g.id} owner={own} />
                  <CommentForm busy={busy} onSubmit={(body) => save(`/api/leadership/goals/${g.id}/comments`, {body}, 'Comment posted')} />
                </article>
              );
            })}
          </section>

          <Section title="Group activity">
            {data.updates?.length === 0 && <p className="muted">No activity yet. Progress updates and comments from your group show up here.</p>}
            <ul className="feed">
              {data.updates?.map((x) => (
                <li key={x.id}>
                  <p>
                    <strong>{x.display_name}</strong> <span className="muted">on {x.title}</span>
                  </p>
                  <p>{x.body}</p>
                  <p className="muted small">{relativeTime(x.created_at)}</p>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}

      <ChallengeBoard semester={semester} memberId={data?.memberId} manager={manager} />

      {addingGoal && (
        <GoalSheet
          busy={busy}
          onClose={() => setAddingGoal(false)}
          onSubmit={async (goal) => {
            const failed = await save(base + '/goals', goal, 'Goal created');
            if (!failed) setAddingGoal(false);
            return failed;
          }}
        />
      )}
      {updating && (
        <ProgressSheet
          goal={updating}
          busy={busy}
          onClose={() => setUpdating(null)}
          onSubmit={async (progress, note) => {
            const failed = await save(`/api/leadership/goals/${updating.id}/progress`, {progress, note}, 'Progress updated');
            if (!failed) setUpdating(null);
            return failed;
          }}
        />
      )}
    </>
  );
}

function GoalSheet({busy, onClose, onSubmit}: {busy: boolean; onClose: () => void; onSubmit: (goal: {title: unknown; target: number; dueOn: unknown}) => Promise<string>}) {
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(await onSubmit({title: f.get('title'), target: Number(f.get('target')), dueOn: f.get('due')}));
  }
  return (
    <Sheet open onClose={onClose} title="Add a personal goal" description="Only your group can see your goals. They can't see your attendance or points.">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Personal goal" className="wide">
          <input name="title" required maxLength={160} placeholder="e.g. Read 3 books" />
        </Field>
        <Field label="Target" hint="Days, tasks, miles or another count.">
          <input name="target" type="number" min={1} max={1000000} required defaultValue={1} />
        </Field>
        <Field label="Deadline">
          <input name="due" type="date" required />
        </Field>
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Create goal</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function ProgressSheet({goal, busy, onClose, onSubmit}: {goal: Goal; busy: boolean; onClose: () => void; onSubmit: (progress: number, note: unknown) => Promise<string>}) {
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(await onSubmit(Number(f.get('progress')), f.get('note')));
  }
  return (
    <Sheet open onClose={onClose} title="Update my progress" description={`${goal.title}: ${goal.progress} of ${goal.target} so far.`}>
      <form className="form-stack" onSubmit={submit}>
        <Field label="Total progress" hint={`Your new total, out of ${goal.target}.`}>
          <input name="progress" type="number" min={0} max={1000000} defaultValue={goal.progress} required />
        </Field>
        <Field label="Update note" hint="Your group sees this in Group activity.">
          <input name="note" maxLength={1000} required />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Update my progress</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function CommentForm({busy, onSubmit}: {busy: boolean; onSubmit: (body: unknown) => Promise<string>}) {
  const [error, setError] = useState('');
  return (
    <form
      className="comment-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const failed = await onSubmit(new FormData(form).get('body'));
        setError(failed);
        if (!failed) form.reset();
      }}
    >
      <Field label="Encouragement or comment" error={error}>
        <input name="body" required maxLength={1000} />
      </Field>
      <Button variant="outline" disabled={busy}>
        Post comment
      </Button>
    </form>
  );
}

type GroupRow = {id: string; name: string; display_name: string | null};

/** Leadership Officer tools: create groups, assign members, publish challenges. */
function Management({semester}: {semester: string}) {
  const base = '/api/leadership/' + semester;
  const groups = useLiveQuery<GroupRow[]>(base + '/groups');
  const roster = useLiveQuery<Array<{id: string; display_name: string}>>(base + '/roster', ONCE);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'group' | 'assign' | null>(null);
  const [error, setError] = useState('');
  const rows = Array.isArray(groups.data) ? groups.data : [];
  const unique = Array.from(new Map(rows.map((g) => [g.id, g])).values());
  const membersOf = (id: string) => rows.filter((x) => x.id === id).map((x) => x.display_name).filter(Boolean) as string[];

  async function save(path: string, body: unknown, success: string) {
    setBusy(true);
    setError('');
    try {
      await api.post(base + path, body);
      groups.refresh();
      toast.success(success);
      setPanel(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function open(next: 'group' | 'assign') {
    setError('');
    setPanel(next);
  }

  return (
    <>
      <section className="panel" aria-labelledby="groups-heading">
        <div className="section-heading">
          <h2 id="groups-heading">Groups</h2>
          <div className="button-row">
            <Button onClick={() => open('group')}>
              <Plus size={18} aria-hidden="true" />
              Create group
            </Button>
            <Button variant="outline" disabled={unique.length === 0} onClick={() => open('assign')}>
              <UserPlus size={17} aria-hidden="true" />
              Assign a member
            </Button>
          </div>
        </div>
        {(groups.error || roster.error) && <ErrorMessage message={groups.error || roster.error} />}
        {!groups.data && !groups.error && <SkeletonRows count={2} label="Loading groups" />}
        {groups.data && unique.length === 0 && (
          <EmptyState icon={Users} title="No groups yet">
            Create a group, then assign members to it. Challenges can be published once at least one member is in a group.
          </EmptyState>
        )}
        <ul className="group-roster">
          {unique.map((g) => (
            <li key={g.id}>
              <strong>{g.name}</strong>
              <span className="muted">{membersOf(g.id).join(', ') || 'No members yet'}</span>
              <Badge>{membersOf(g.id).length} {membersOf(g.id).length === 1 ? 'member' : 'members'}</Badge>
            </li>
          ))}
        </ul>
      </section>

      <PublishChallenge semester={semester} disabled={!rows.some((g) => g.display_name)} />

      {panel === 'group' && (
        <Sheet open onClose={() => setPanel(null)} title="Create group">
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save('/groups', {name: new FormData(e.currentTarget).get('name')}, 'Group created');
            }}
          >
            <Field label="Group name" error={error}>
              <input name="name" maxLength={80} required />
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setPanel(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>Create group</Button>
            </footer>
          </form>
        </Sheet>
      )}
      {panel === 'assign' && (
        <Sheet open onClose={() => setPanel(null)} title="Assign a member" description="A member belongs to one group per semester. Assigning again moves them. Challenges already published keep the group they had then.">
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save('/assign', {memberId: f.get('member'), groupId: f.get('group')}, 'Member assigned');
            }}
          >
            <Field label="Member">
              <select name="member" required defaultValue="">
                <option value="" disabled>
                  Select a member
                </option>
                {roster.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Group" error={error}>
              <select name="group" required>
                {unique.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setPanel(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>Assign member</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </>
  );
}

/** Optional photos on a goal. Only the group can see them; only the owner can add or delete. */
function Photos({goal, owner}: {goal: string; owner: boolean}) {
  const live = useLiveQuery<Array<{id: string}>>('/api/leadership/goals/' + goal + '/photos');
  const confirm = useConfirm();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const photos = Array.isArray(live.data) ? live.data : [];

  async function upload(file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append('photo', file);
    setBusy(true);
    setError('');
    try {
      await api.postForm('/api/leadership/goals/' + goal + '/photos', form);
      toast.success('Photo added');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const yes = await confirm({title: 'Delete this photo?', body: 'It is removed for everyone in your group.', confirmLabel: 'Delete photo', tone: 'danger'});
    if (!yes) return;
    try {
      await api.post('/api/leadership/photos/' + id + '/delete', {});
      toast.success('Photo deleted');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!owner && photos.length === 0 && !live.error) return null;
  return (
    <div className="goal-photos">
      {(error || live.error) && <ErrorMessage message={error || live.error} />}
      {photos.length > 0 && (
        <ul className="photo-grid" aria-label="Goal photos, visible only to your group">
          {photos.map((p) => (
            <li key={p.id}>
              <img src={'/api/leadership/photos/' + p.id} alt="Group goal progress photo" loading="lazy" />
              {owner && (
                <Button variant="ghost" onClick={() => void remove(p.id)}>
                  Delete photo
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {owner && (
        <label className="button button-ghost file-button">
          <Camera size={17} aria-hidden="true" />
          {busy ? 'Uploading…' : 'Add a photo'}
          <input type="file" accept="image/jpeg,image/png" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {owner && <p className="muted small">JPEG or PNG up to 20 MB. Only your group can see it.</p>}
    </div>
  );
}
