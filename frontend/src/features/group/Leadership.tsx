import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {useLiveQuery,ONCE} from '@/lib/useLiveQuery';
import {Button} from '@/components/ui/button';
import {ChallengeBoard, PublishChallenge} from '@/features/group/Challenges';
import {Link} from '@/lib/router';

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

function goalStatus(g: Goal): string {
  if (g.progress >= g.target) return 'Completed';
  return g.progress ? 'In progress' : 'Not started';
}

export function Leadership({semester, portal}: {semester: string; portal: boolean}) {
  const base = '/api/leadership/' + semester;
  const permission = useLiveQuery<{manager: boolean}>(base + '/access', ONCE);
  const mine = useLiveQuery<GroupData>(base + '/my-group');
  const manage = portal;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const manager = !!permission.data?.manager;

  async function save(path: string, body: unknown) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.post(path, body);
      mine.refresh();
      setMessage('Saved.');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createGoal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await save(base + '/goals', {title: f.get('title'), target: Number(f.get('target')), dueOn: f.get('due')})) form.reset();
  }

  const data = mine.data;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My Group</h1>
          <p className="muted">Personal goals are private to your group. Challenge scores never change attendance points.</p>
        </div>
        {manager && (
          <Button variant="outline" asChild><Link to={manage ? '/group' : '/group/portal'}>{manage ? 'Back to my group' : 'Leadership Portal'}</Link></Button>
        )}
      </div>
      {(error || mine.error) && <p className="notice error" role="alert">{error || mine.error}</p>}
      {message && <p className="notice success" role="status">{message}</p>}

      {manage && manager ? <Management semester={semester}/> : data?.assigned ? (
        <>
          <section className="panel">
            <h2>{data.group?.name}</h2>
            <p>{data.members?.map(m => m.display_name).join(', ')}</p>
            <form className="event-form" onSubmit={createGoal}>
              <label className="wide">Personal goal<input name="title" required maxLength={160}/></label>
              <label>Target (days, tasks or another count)
                <input name="target" type="number" min={1} max={1000000} required defaultValue={1}/>
              </label>
              <label>Deadline<input name="due" type="date" required/></label>
              <Button disabled={busy}>Create goal</Button>
            </form>
          </section>

          {data.goals?.map(g => {
            const own = g.member_id === data.memberId;
            return (
              <section className="panel" key={g.id}>
                <h2>{g.title}</h2>
                <p>{g.display_name} · {g.progress}/{g.target} · Due {g.due_on} · {goalStatus(g)}</p>
                <progress value={Math.min(g.progress, g.target)} max={g.target} aria-label={'Progress on ' + g.title}/>
                {own && (
                  <form className="event-form" onSubmit={e => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void save('/api/leadership/goals/' + g.id + '/progress', {progress: Number(f.get('progress')), note: f.get('note')});
                  }}>
                    <label>Total progress<input name="progress" type="number" min={0} max={1000000} defaultValue={g.progress} required/></label>
                    <label>Update note<input name="note" maxLength={1000} required/></label>
                    <Button disabled={busy}>Update my progress</Button>
                  </form>
                )}
                <Photos goal={g.id} owner={own}/>
                <form className="event-form" onSubmit={async e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  if (await save('/api/leadership/goals/' + g.id + '/comments', {body: new FormData(form).get('body')})) form.reset();
                }}>
                  <label className="wide">Encouragement or comment<input name="body" required maxLength={1000}/></label>
                  <Button variant="outline" disabled={busy}>Post comment</Button>
                </form>
              </section>
            );
          })}

          <section className="panel">
            <h2>Group activity</h2>
            {data.updates?.length === 0 && <p className="muted">No activity yet.</p>}
            {data.updates?.map(x => (
              <p key={x.id}>
                <strong>{x.display_name}</strong> · {x.title}<br/>{x.body}<br/>
                <span className="muted small">{new Date(x.created_at).toLocaleString()}</span>
              </p>
            ))}
          </section>
        </>
      ) : data ? (
        <section className="panel">
          <h2>No group assigned yet</h2>
          <p>Your Leadership Officer will assign your group for this semester.</p>
        </section>
      ) : null}

      <ChallengeBoard semester={semester} memberId={data?.memberId} manager={manager}/>
    </>
  );
}

type GroupRow = {id: string; name: string; display_name: string | null};

function Management({semester}: {semester: string}) {
  const base = '/api/leadership/' + semester;
  const groups = useLiveQuery<GroupRow[]>(base + '/groups');
  const roster = useLiveQuery<Array<{id: string; display_name: string}>>(base + '/roster', ONCE);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const unique = Array.from(new Map(groups.data?.map(g => [g.id, g])).values());

  async function save(path: string, body: unknown) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.post(base + path, body);
      groups.refresh();
      setMessage('Saved.');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Leadership Portal</h2>
      <p>Manage group assignments and publish challenges. This view does not show any group's personal goals or photos.</p>
      {(error || groups.error || roster.error) && <p className="notice error" role="alert">{error || groups.error || roster.error}</p>}
      {message && <p className="notice success" role="status">{message}</p>}

      <section className="subsection" aria-labelledby="groups-heading">
      <h3 id="groups-heading">Groups</h3>
      <div className="group-forms">
      <form className="event-form" onSubmit={async e => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await save('/groups', {name: new FormData(form).get('name')})) form.reset();
      }}>
        <label>Group name<input name="name" maxLength={80} required/></label>
        <Button disabled={busy}>Create group</Button>
      </form>
      <form className="event-form" onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void save('/assign', {memberId: f.get('member'), groupId: f.get('group')});
      }}>
        <label>Member
          <select name="member" required>{roster.data?.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
        </label>
        <label>Group
          <select name="group" required>{unique.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>
        <Button disabled={busy || !unique.length}>Assign member</Button>
      </form>
      </div>
      {unique.length > 0 && (
        <ul className="group-roster">
          {unique.map(g => (
            <li key={g.id}>
              <strong>{g.name}</strong>
              <span className="muted">{groups.data?.filter(x => x.id === g.id).map(x => x.display_name).filter(Boolean).join(', ') || 'No members'}</span>
            </li>
          ))}
        </ul>
      )}
      </section>

      <PublishChallenge semester={semester} disabled={!groups.data?.some(g => g.display_name)}/>
    </section>
  );
}

function Photos({goal, owner}: {goal: string; owner: boolean}) {
  const live = useLiveQuery<Array<{id: string}>>('/api/leadership/goals/' + goal + '/photos');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      await api.postForm('/api/leadership/goals/' + goal + '/photos', new FormData(form));
      form.reset();
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h3>Optional group-private photos</h3>
      {(error || live.error) && <p className="notice error" role="alert">{error || live.error}</p>}
      {owner && (
        <form onSubmit={upload}>
          <label>Photo (JPEG or PNG, up to 20 MB)<input type="file" name="photo" accept="image/jpeg,image/png" required/></label>
          <Button disabled={busy}>Upload photo</Button>
        </form>
      )}
      {live.data?.map(p => (
        <div key={p.id}>
          <img src={'/api/leadership/photos/' + p.id} alt="Group goal progress photo" loading="lazy" style={{maxWidth: '100%', maxHeight: 240}}/>
          {owner && (
            <Button variant="outline" onClick={async () => {
              try {
                await api.post('/api/leadership/photos/' + p.id + '/delete', {});
                live.refresh();
              } catch (err) {
                setError((err as Error).message);
              }
            }}>Delete photo</Button>
          )}
        </div>
      ))}
    </div>
  );
}
