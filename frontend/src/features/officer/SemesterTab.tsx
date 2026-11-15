import {useState, type FormEvent} from 'react';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import type {Appointee, SemesterRow} from '@/features/officer/types';
import {shortDay} from '@/features/progress/Pace';
import {api} from '@/lib/api';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

/** Starts a new semester. Earlier semesters stay available in the semester picker. */
export function SemesterCreator() {
  const {reloadSemesters} = useSession();
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await api.post('/api/officer/semesters', {
        name: f.get('name'),
        academicYear: f.get('year'),
        startsOn: f.get('start'),
        endsOn: f.get('end'),
      });
      await reloadSemesters();
      form.reset();
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <Button variant="outline" onClick={() => setOpen(!open)}>
        Create semester
      </Button>
      {open && (
        <form className="event-form" onSubmit={submit}>
          <p className="muted wide">
            New semesters start with zero points. Previous records remain available in the semester selector. Current organization
            members remain on the roster.
          </p>
          <label>
            Semester name
            <input name="name" required maxLength={80} placeholder="Spring 2027" />
          </label>
          <label>
            Academic year
            <input name="year" required maxLength={30} placeholder="2026–2027" />
          </label>
          <label>
            Starts
            <input name="start" type="date" required />
          </label>
          <label>
            Ends
            <input name="end" type="date" required />
          </label>
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>Create semester</Button>
        </form>
      )}
    </section>
  );
}

/** Existing officers appoint and revoke the semester's Leadership Officer(s). Appointment never unlocks group goals. */
export function LeadershipAppointment({semester}: {semester: string}) {
  const roster = useLiveQuery<Array<{id: string; display_name: string; active: boolean}>>('/api/officer/roster', ONCE);
  const appointees = useLiveQuery<Appointee[]>('/api/leadership/' + semester + '/officers', ONCE);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const list = Array.isArray(appointees.data) ? appointees.data : [];

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      setMessage(success);
      appointees.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="panel">
      <summary>Leadership Officers for this semester ({list.length})</summary>
      {appointees.error && (
        <p className="notice error" role="alert">
          {appointees.error}
        </p>
      )}
      {appointees.data && list.length === 0 && <p className="muted">No Leadership Officer yet.</p>}
      <ul className="entry-log">
        {list.map((a) => (
          <li key={a.member_id}>
            <strong>{a.display_name}</strong>{' '}
            <span className="small muted">
              {a.email} · appointed {new Date(a.appointed_at).toLocaleDateString()}
              {a.appointed_by_name ? ' by ' + a.appointed_by_name : ''}
            </span>{' '}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    `Remove ${a.display_name}'s Leadership Officer access for this semester? Their own group membership is unchanged.`,
                  )
                )
                  void run(
                    () => api.post('/api/leadership/' + semester + '/officers/' + a.member_id + '/revoke', {}),
                    'Leadership access removed.',
                  );
              }}
            >
              Revoke
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="event-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm('Grant leadership management for this semester? This does not grant access to other groups’ goals.'))
            return;
          const memberId = new FormData(e.currentTarget).get('member');
          void run(
            () => api.post('/api/leadership/' + semester + '/appoint', {memberId}),
            'Leadership access assigned. They can open My Group > Leadership Portal.',
          );
        }}
      >
        <label>
          Member
          <select required name="member">
            {roster.data
              ?.filter((m) => m.active && !list.some((a) => a.member_id === m.id))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
          </select>
        </label>
        <Button disabled={busy}>Assign leadership access</Button>
      </form>
      {message && <p role="status">{message}</p>}
    </details>
  );
}

/** Pace needs semester dates. Lets officers set or correct them for the selected semester. */
export function SemesterDates({semester, onlyWhenMissing = false}: {semester: string; onlyWhenMissing?: boolean}) {
  const list = useLiveQuery<SemesterRow[]>('/api/semesters', ONCE);
  const current = list.data?.find((s) => s.id === semester);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!current) return null;
  const missing = !current.starts_on || !current.ends_on;
  if (onlyWhenMissing && !missing) return null;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api.post('/api/officer/semesters/' + semester + '/dates', {startsOn: f.get('start'), endsOn: f.get('end')});
      setEditing(false);
      list.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={'panel semester-dates' + (missing ? ' needs-attention' : '')} aria-label="Semester dates">
      {missing ? (
        <p>
          <strong>{current.name} has no start and end dates.</strong> Members can't see whether they're on pace until they're set.
        </p>
      ) : (
        <p>
          <strong>{current.name}:</strong> {shortDay(current.starts_on!)} – {shortDay(current.ends_on!)}. Pace on every member's
          progress uses these dates.
        </p>
      )}
      {missing || editing ? (
        <form className="event-form" onSubmit={save}>
          <label>
            Starts
            <input name="start" type="date" required defaultValue={current.starts_on ?? ''} />
          </label>
          <label>
            Ends
            <input name="end" type="date" required defaultValue={current.ends_on ?? ''} />
          </label>
          <Button disabled={busy}>Save semester dates</Button>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <Button variant="outline" onClick={() => setEditing(true)}>
          Change dates
        </Button>
      )}
    </section>
  );
}
