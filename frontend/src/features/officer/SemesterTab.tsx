import {useState, type FormEvent} from 'react';
import {CalendarPlus, ShieldPlus} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Field, Section} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, rolloverSemester, setSemesterClosed, setSemesterDates, type RosterMember} from '@/features/officer/api';
import type {Appointee} from '@/features/officer/types';
import {api} from '@/lib/api';
import {calendarDay, shortDate, dateOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

/** "Fall 2026" → "Spring 2027", "Spring 2027" → "Fall 2027". Empty when the name isn't in that form. */
function nextSemesterName(current: string | undefined): {name: string; year: string} {
  const match = /^(Fall|Spring)\s+(\d{4})$/i.exec(current?.trim() ?? '');
  if (!match) return {name: '', year: ''};
  const year = Number(match[2]);
  return match[1].toLowerCase() === 'fall' ? {name: `Spring ${year + 1}`, year: `${year}–${year + 1}`} : {name: `Fall ${year}`, year: `${year}–${year + 1}`};
}

/**
 * Semester rollover: start the next semester in one guided step. The roster carries over by itself; everyone
 * starts at zero. Earlier semesters stay in the semester picker and can be closed so they become read-only.
 */
const NO_SEMESTERS = "Your position doesn't include setting up semesters.";
const NO_ROSTER = "Your position doesn't include appointing Leadership Officers.";

export function SemesterCreator() {
  const {perms} = useSession();
  const {semester, semesterName, reloadSemesters, setSemester} = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{name: string; copied: number} | null>(null);
  const suggestion = nextSemesterName(semesterName);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const name = String(f.get('name')).trim();
      const copy = f.get('copyGd') === 'on';
      const result = await rolloverSemester({
        name,
        academicYear: String(f.get('year')).trim(),
        startsOn: String(f.get('start')),
        endsOn: String(f.get('end')),
        copyGdActivitiesFrom: copy && semester ? semester : null,
        closePrevious: copy && f.get('closePrevious') === 'on',
      });
      await reloadSemesters();
      setSemester(result.id);
      setCreated({name, copied: result.copiedActivities});
      toast.success(`${name} created`);
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title="Start the next semester"
      action={
        <Button variant="outline" disabled={!perms.can('semesters')} title={perms.can('semesters') ? undefined : NO_SEMESTERS} onClick={() => setOpen(true)}>
          <CalendarPlus size={17} aria-hidden="true" />
          Start a semester
        </Button>
      }
    >
      <p className="muted small">
        A new semester starts everyone at zero points. Everyone on the roster stays on it, and earlier semesters stay viewable in the semester picker.
      </p>
      {created && (
        <div className="notice success next-steps" role="status">
          <p>
            <strong>{created.name} is ready and selected.</strong>
            {created.copied > 0 ? ` ${created.copied} Gladiator Dash ${created.copied === 1 ? 'activity was' : 'activities were'} copied.` : ''} Next:
          </p>
          <ul>
            <li>
              <Link to="/officer/events">Create the first events</Link>
            </li>
            <li>Assign Leadership Officers below, then set up groups in the Leadership Portal</li>
            <li>
              <Link to="/officer/settings">Review settings and the Gladiator Dash activity list</Link>
            </li>
          </ul>
        </div>
      )}
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Start a semester" description="You can correct the dates later. Points and attendance from earlier semesters are not changed.">
          <form className="form-grid" onSubmit={submit}>
            <Field label="Semester name">
              <input name="name" required maxLength={80} placeholder="Spring 2027" defaultValue={suggestion.name} />
            </Field>
            <Field label="Academic year">
              <input name="year" required maxLength={30} placeholder="2026–2027" defaultValue={suggestion.year} />
            </Field>
            <Field label="Starts">
              <input name="start" type="date" required />
            </Field>
            <Field label="Ends">
              <input name="end" type="date" required />
            </Field>
            {semester && (
              <>
                <label className="checkbox-label wide">
                  <input type="checkbox" name="copyGd" defaultChecked />
                  <span>
                    Carry over from {semesterName}
                    <span className="small muted check-hint">Copies its Gladiator Dash activity list. Points, events and groups always start fresh.</span>
                  </span>
                </label>
                <label className="checkbox-label wide">
                  <input type="checkbox" name="closePrevious" />
                  <span>
                    Also close {semesterName}
                    <span className="small muted check-hint">Makes it read-only. An officer can reopen it later to make corrections.</span>
                  </span>
                </label>
              </>
            )}
            {error && (
              <div className="wide">
                <ErrorMessage message={error} />
              </div>
            )}
            <footer className="modal-foot wide">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy}>{busy ? 'Creating…' : 'Create semester'}</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </Section>
  );
}

/** Whether the selected semester is open or closed (read-only), with the button to change it. */
export function SemesterStatus({semester}: {semester: string}) {
  const {semesters, reloadSemesters, canAdmin} = useSession();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const current = semesters.find((s) => s.id === semester);
  if (!current) return null;
  const closed = !!current.closed;

  async function toggle() {
    const yes = await confirm(
      closed
        ? {title: `Reopen ${current!.name}?`, body: 'Officers will be able to change its points, events and Gladiator Dash again. Reopening is recorded in the audit log.', confirmLabel: 'Reopen semester'}
        : {
            title: `Close ${current!.name}?`,
            body: 'It becomes read-only: no check-ins, new events, corrections, point requests or Gladiator Dash changes. Everything stays viewable, and an officer can reopen it.',
            confirmLabel: 'Close semester',
            tone: 'danger',
          },
    );
    if (!yes) return;
    setBusy(true);
    try {
      await setSemesterClosed(semester, !closed);
      await reloadSemesters();
      toast.success(closed ? 'Semester reopened' : 'Semester closed');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-label="Semester status">
      <div className="row-with-action">
        <p>
          <strong>{current.name} is {closed ? 'closed' : 'open'}.</strong>{' '}
          {closed ? 'Its records are read-only until an Admin reopens it.' : 'Close it after final corrections so its records can no longer change.'}
        </p>
        {canAdmin ? (
          <Button variant="outline" disabled={busy} onClick={() => void toggle()}>
            {closed ? 'Reopen semester' : 'Close semester'}
          </Button>
        ) : (
          <span className="muted small">Only an Admin can close or reopen a semester.</span>
        )}
      </div>
    </section>
  );
}

/** Existing officers appoint and revoke the semester's Leadership Officer(s). Appointment never unlocks group goals. */
export function LeadershipAppointment({semester}: {semester: string}) {
  const {perms} = useSession();
  const roster = useLiveQuery<RosterMember[]>(officerPaths.roster, ONCE);
  const appointees = useLiveQuery<Appointee[]>('/api/leadership/' + semester + '/officers', ONCE);
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const list = Array.isArray(appointees.data) ? appointees.data : [];
  const candidates = (Array.isArray(roster.data) ? roster.data : []).filter((m) => m.active && !list.some((a) => a.member_id === m.id));

  async function run(action: () => Promise<unknown>, success: string): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      appointees.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function revoke(a: Appointee) {
    const yes = await confirm({
      title: `Remove ${a.display_name}'s leadership access?`,
      body: 'They lose the Leadership Portal for this semester. Their own group membership is unchanged.',
      confirmLabel: 'Revoke',
      tone: 'danger',
    });
    if (yes) await run(() => api.post(`/api/leadership/${semester}/officers/${a.member_id}/revoke`, {}), 'Leadership access removed.');
  }

  async function appoint(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const memberId = new FormData(e.currentTarget).get('member');
    if (await run(() => api.post(`/api/leadership/${semester}/appoint`, {memberId}), 'Leadership access assigned.')) setAdding(false);
  }

  return (
    <Section
      title={`Leadership Officers (${list.length})`}
      action={
        <Button variant="outline" disabled={!perms.can('roster')} title={perms.can('roster') ? undefined : NO_ROSTER} onClick={() => setAdding(true)}>
          <ShieldPlus size={17} aria-hidden="true" />
          Assign leadership access
        </Button>
      }
    >
      <p className="muted small">
        Leadership Officers manage groups and publish challenges for this semester from My Group → Leadership Portal. Officers holding the Leadership position can do this in every semester without an appointment. They never see other groups' goals or photos.
      </p>
      {appointees.error && <ErrorMessage message={appointees.error} />}
      {appointees.data && list.length === 0 && <p className="muted">No Leadership Officer yet for this semester.</p>}
      <ul className="entry-log">
        {list.map((a) => (
          <li key={a.member_id} className="row-with-action">
            <div>
              <strong>{a.display_name}</strong>
              <div className="small muted">
                {a.email} · appointed {shortDate(a.appointed_at)}
                {a.appointed_by_name ? ' by ' + a.appointed_by_name : ''}
              </div>
            </div>
            <Button variant="outline" disabled={busy || !perms.can('roster')} onClick={() => void revoke(a)}>
              Revoke
            </Button>
          </li>
        ))}
      </ul>
      {adding && (
        <Sheet open onClose={() => setAdding(false)} title="Assign leadership access" description="This lets the member manage groups and challenges for this semester. It does not grant access to other groups' goals.">
          <form className="form-stack" onSubmit={appoint}>
            <Field label="Member">
              <select required name="member" defaultValue="">
                <option value="" disabled>
                  Select a member
                </option>
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button disabled={busy}>Assign leadership access</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </Section>
  );
}

/** Pace needs semester dates. Lets officers set or correct them for the selected semester. */
export function SemesterDates({semester, onlyWhenMissing = false}: {semester: string; onlyWhenMissing?: boolean}) {
  const {perms} = useSession();
  const {semesters, reloadSemesters} = useSession();
  const toast = useToast();
  const current = semesters.find((s) => s.id === semester);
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
      await setSemesterDates(semester, String(f.get('start')), String(f.get('end')));
      await reloadSemesters();
      toast.success('Semester dates saved');
      setEditing(false);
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
        <div className="row-with-action">
          <p>
            <strong>{current.name}:</strong> {calendarDay(current.starts_on!)} – {calendarDay(current.ends_on!)}. Pace on every member's progress uses these dates.
          </p>
          {!editing && (
            <Button variant="outline" disabled={!perms.can('semesters')} title={perms.can('semesters') ? undefined : NO_SEMESTERS} onClick={() => setEditing(true)}>
              Change dates
            </Button>
          )}
        </div>
      )}
      {(missing || editing) && (
        <form className="form-grid dates-form" onSubmit={save}>
          <Field label="Starts">
            <input name="start" type="date" required defaultValue={dateOnly(current.starts_on)} />
          </Field>
          <Field label="Ends" error={error}>
            <input name="end" type="date" required defaultValue={dateOnly(current.ends_on)} />
          </Field>
          <div className="button-row wide">
            <Button disabled={busy}>Save semester dates</Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
