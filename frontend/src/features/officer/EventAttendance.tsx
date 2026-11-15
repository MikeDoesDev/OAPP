import {useState, type FormEvent} from 'react';
import {ArrowLeft} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {exportRows, LiveStatus, useCorrections} from '@/features/officer/shared';
import type {Attendance, EventRow, MemberRow} from '@/features/officer/types';
import {api} from '@/lib/api';
import {formatTime as time} from '@/lib/format';
import {Link} from '@/lib/router';
import {LIVE, useLiveQuery} from '@/lib/useLiveQuery';

/** One event for officers: live attendance, QR and password, close check-in, corrections, missed attendance. */
export function EventAttendance({id, semester}: {id: string; semester: string}) {
  const [share, setShare] = useState('');
  const live = useLiveQuery<{event: EventRow; attendance: Attendance[]; validCount: number}>(
    '/api/officer/events/' + id + '/attendance',
    LIVE,
  );
  const members = useLiveQuery<MemberRow[]>('/api/officer/members?semesterId=' + semester);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [password, setPassword] = useState(''),
    [showPassword, setShowPassword] = useState(false);
  const [correction, setCorrection] = useState<Attendance | null>(null),
    [reason, setReason] = useState('');
  const correct = useCorrections();
  function balance(memberId: string | undefined, category: string) {
    const m = members.data?.find((m) => m.id === memberId);
    return m ? Number(m[category.toLowerCase() as 'service' | 'brotherhood' | 'leadership']) : null;
  }
  async function mutation(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      setMessage(success);
      live.refresh();
      members.refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    const memberId = String(f.get('memberId'));
    const name = members.data?.find((m) => m.id === memberId)?.display_name ?? 'this member';
    const category = live.data!.event.category,
      points = live.data!.event.points,
      before = balance(memberId, category);
    if (
      !window.confirm(
        `Add ${name} to this event? ${category} points: ${before ?? '?'} → ${before === null ? '?' : before + points} (+${points}).`,
      )
    )
      return;
    const success = await mutation(
      () => correct('/api/officer/events/' + id + '/attendance', {memberId, semesterId: semester, reason: f.get('reason')}),
      'Missed attendance added.',
    );
    if (success) form.reset();
  }
  const data = live.data;
  return (
    <>
      <Button variant="ghost" asChild>
        <Link to="/officer/events">
          <ArrowLeft size={17} />
          Back to events
        </Link>
      </Button>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      <LiveStatus {...live} />
      {data && (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>{data.event.title}</h2>
                <p>
                  {data.validCount} valid attendees · {data.event.category} · {data.event.points} points each
                </p>
                <p className="muted small">
                  {time(data.event.opens_at)} — {time(data.event.closes_at)} ·{' '}
                  {data.event.closed ? 'Closed' : 'Check-in window applies'}
                </p>
                <EventMemberDetails event={data.event} onSaved={live.refresh} />
              </div>
              {!data.event.closed && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Close check-in for this event?'))
                      void mutation(() => api.post('/api/officer/events/' + id + '/close', {}), 'Check-in closed.');
                  }}
                >
                  Close check-in
                </Button>
              )}
            </div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void mutation(async () => {
                  const r = await api.post<{token: string}>('/api/officer/events/' + id + '/share', {});
                  setShare(r.token);
                }, 'Check-in link ready.')
              }
            >
              Show link and QR
            </Button>
            {share && (
              <section className="qr-panel">
                <div>
                  <label>
                    Check-in link
                    <input readOnly value={location.origin + '/check-in/' + share} onFocus={(e) => e.target.select()} />
                  </label>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void mutation(() => navigator.clipboard.writeText(location.origin + '/check-in/' + share), 'Link copied.')
                    }
                  >
                    Copy link
                  </Button>{' '}
                  <a href={'/api/officer/qr/' + share} download="event-qr.png">
                    Download QR
                  </a>
                  <p className="muted small">This link stays the same. Check-in windows and passwords still apply.</p>
                </div>
                <img width={200} height={200} src={'/api/officer/qr/' + share} alt="Event check-in QR" />
              </section>
            )}
            <Button variant="outline" onClick={() => setShowPassword(!showPassword)}>
              Change event password
            </Button>
            {showPassword && (
              <form
                className="correction-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    !window.confirm(password ? 'Replace this event’s password?' : 'Remove password protection from this event?')
                  )
                    return;
                  const success = await mutation(
                    () => api.post('/api/officer/events/' + id + '/password', {password: password || null}),
                    'Password settings updated.',
                  );
                  if (success) {
                    setPassword('');
                    setShowPassword(false);
                  }
                }}
              >
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={4}
                    maxLength={72}
                  />
                  <span className="small muted">
                    Leave blank to remove password protection. Existing passwords are never displayed.
                  </span>
                </label>
                <Button disabled={busy}>Save password settings</Button>
              </form>
            )}
          </section>
          <section className="panel">
            <h2>Attendance</h2>
            <Button variant="outline" onClick={() => exportRows('attendance', data.attendance)}>
              Export attendance CSV
            </Button>
            {data.attendance.length === 0 ? (
              <p className="muted">No check-ins yet. New accepted check-ins appear here automatically.</p>
            ) : (
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Recorded at</th>
                      <th>Points</th>
                      <th>Entry type</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.attendance.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <strong>{a.display_name}</strong>
                          <div className="small muted">{a.email}</div>
                          {a.reason && <div className="small muted">{a.reason}</div>}
                        </td>
                        <td>{time(a.recorded_at)}</td>
                        <td>
                          {a.revoked ? 0 : a.awarded_points}
                          <span className="small muted"> / {a.awarded_points} awarded</span>
                        </td>
                        <td>{a.source === 'officer' ? 'Officer-added' : 'Member check-in'}</td>
                        <td>{a.revoked ? 'Revoked' : 'Valid'}</td>
                        <td>
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              setCorrection(a);
                              setReason('');
                            }}
                          >
                            {a.revoked ? 'Restore credit' : 'Revoke credit'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {correction && (
              <form
                className="correction-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    !window.confirm(
                      `${correction.revoked ? 'Restore' : 'Remove'} ${correction.awarded_points} ${correction.category} points for ${correction.display_name}?`,
                    )
                  )
                    return;
                  const success = await mutation(
                    () => correct('/api/officer/attendance/' + correction.id + '/status', {revoked: !correction.revoked, reason}),
                    'Attendance corrected.',
                  );
                  if (success) setCorrection(null);
                }}
              >
                <h3>
                  {correction.revoked ? 'Restore' : 'Revoke'} attendance: {correction.display_name}
                </h3>
                <p className="muted">
                  Change: {correction.revoked ? '+' : '−'}
                  {correction.awarded_points} {correction.category} points. The original record will be preserved.
                </p>
                <label>
                  Reason
                  <textarea required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <div>
                  <Button disabled={busy}>Confirm correction</Button>{' '}
                  <Button type="button" variant="ghost" onClick={() => setCorrection(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </section>
          <section className="panel">
            <h2>Add missed attendance</h2>
            <p className="muted small">
              Use when someone attended but could not check in. The timestamp will show when you added the record.
            </p>
            <form className="correction-form" onSubmit={add}>
              <label>
                Member
                <select name="memberId" required defaultValue="">
                  <option value="" disabled>
                    Select a member
                  </option>
                  {(members.data ?? [])
                    .filter((m) => m.active)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.display_name} ({m.email})
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Reason
                <textarea name="reason" required maxLength={500} />
              </label>
              <Button disabled={busy || !members.data}>
                Add attendance (+{data.event.points} {data.event.category})
              </Button>
            </form>
          </section>
        </>
      )}
    </>
  );
}

/** Member-facing details for an event: mandatory flag and location. Points, category and times stay as created. */
function EventMemberDetails({event, onSaved}: {event: EventRow; onSaved: () => void}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api.post('/api/officer/events/' + event.id + '/details', {
        mandatory: f.get('mandatory') === 'on',
        location: String(f.get('location') ?? '').trim() || null,
      });
      setEditing(false);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="event-member-details">
      <p className="small">
        <span className={'status' + (event.mandatory ? ' mandatory' : '')}>{event.mandatory ? 'Mandatory' : 'Optional'}</span>
        {event.location && <span className="muted"> · {event.location}</span>}{' '}
        <Button variant="ghost" onClick={() => setEditing(!editing)}>
          {editing ? 'Cancel' : 'Edit mandatory / location'}
        </Button>
      </p>
      {editing && (
        <form className="event-form" onSubmit={save}>
          <label>
            Location (optional)
            <input name="location" maxLength={120} defaultValue={event.location ?? ''} />
          </label>
          <label className="checkbox-label">
            <input type="checkbox" name="mandatory" defaultChecked={!!event.mandatory} />
            Mandatory event
          </label>
          <Button disabled={busy}>Save event details</Button>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
