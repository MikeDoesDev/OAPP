import {useState, type FormEvent} from 'react';
import {Download, KeyRound, Lock, MapPin, Pencil, QrCode, UserPlus} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, Field, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {
  closeEvent,
  officerPaths,
  setEventDetails,
  setEventLateAfter,
  setEventPassword,
  shareEvent,
  type Attendance,
  type EventAttendanceResponse,
  type EventRow,
  type MemberRow,
} from '@/features/officer/api';
import {eventPhase} from '@/features/officer/EventManager';
import {RequirementPanel} from '@/features/officer/RequirementPanel';
import {CalendarEventPage} from '@/features/officer/CalendarEventPage';
import {exportRows, LiveStatus, useCorrections} from '@/features/officer/shared';
import {toLocalInput} from '@/features/officer/types';
import {formatTime, timeOnly} from '@/lib/format';
import {LIVE, useLiveQuery} from '@/lib/useLiveQuery';

type Panel = 'details' | 'password' | 'add' | null;
const categoryKey = (category: string) => category.toLowerCase() as 'service' | 'brotherhood' | 'leadership';

/** One event for officers: live attendance, QR and password, close check-in, corrections, missed attendance. */
export function EventAttendance({id, semester}: {id: string; semester: string}) {
  const live = useLiveQuery<EventAttendanceResponse>(officerPaths.eventAttendance(id), LIVE);
  const members = useLiveQuery<MemberRow[]>(officerPaths.members(semester));
  const confirm = useConfirm();
  const toast = useToast();
  const correct = useCorrections();
  const [share, setShare] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [correction, setCorrection] = useState<Attendance | null>(null);
  const [relabel, setRelabel] = useState<Attendance | null>(null);
  const back = {to: '/officer/events', label: 'Events'};
  const data = live.data;

  /** Runs a change, shows the result as a toast, and refreshes the lists. Returns the error message, or '' on success. */
  async function run(action: () => Promise<unknown>, success: string): Promise<string> {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      live.refresh();
      members.refresh();
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    const yes = await confirm({
      title: 'Close check-in for this event?',
      body: 'Members will no longer be able to check in with the QR code. You can still add missed attendance by hand.',
      confirmLabel: 'Close check-in',
    });
    if (!yes) return;
    const error = await run(() => closeEvent(id), 'Check-in closed');
    if (error) toast.error(error);
  }

  async function showShare() {
    const error = await run(async () => setShare((await shareEvent(id)).token), 'Check-in link ready');
    if (error) toast.error(error);
  }

  if (!data)
    return (
      <>
        <PageHeader title="Event" back={back} />
        <LiveStatus {...live} />
        {!live.error && <SkeletonRows count={3} label="Loading attendance" />}
      </>
    );

  const event = data.event;
  if (event.kind === 'CALENDAR') return <CalendarEventPage event={event} onChanged={live.refresh} />;
  const phase = eventPhase(event);
  const link = share ? location.origin + '/check-in/' + share : '';

  return (
    <>
      <PageHeader
        title={event.title}
        back={back}
        description={`${event.category} · ${event.points} ${event.points === 1 ? 'point' : 'points'} each`}
        actions={
          !event.closed && (
            <Button variant="outline" disabled={busy} onClick={() => void close()}>
              <Lock size={17} aria-hidden="true" />
              Close check-in
            </Button>
          )
        }
      />
      <LiveStatus {...live} />

      <section className="panel" aria-label="Event summary">
        <div className="event-summary">
          <p className="stat-number">{data.validCount}</p>
          <div>
            <p className="summary-line">
              <strong>{data.validCount} valid attendees</strong>
            </p>
            <p className="muted small">
              {formatTime(event.opens_at)} – {timeOnly(event.closes_at)} · {event.closed ? 'Closed by an officer' : 'Check-in window applies'}
            </p>
            <p className="event-tags">
              <Badge tone={phase.tone}>{phase.label}</Badge>
              <Badge tone={event.mandatory ? 'brand' : 'neutral'}>{event.mandatory ? 'Mandatory' : 'Optional'}</Badge>
              {event.password_required && <Badge>Password protected</Badge>}
              {event.late_after && <Badge>Late after {timeOnly(event.late_after)}</Badge>}
              {event.location && (
                <span className="muted small">
                  <MapPin size={13} aria-hidden="true" /> {event.location}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="button-row">
          <Button disabled={busy} onClick={() => void showShare()}>
            <QrCode size={17} aria-hidden="true" />
            Show link and QR
          </Button>
          <Button variant="outline" onClick={() => setPanel('details')}>
            <Pencil size={16} aria-hidden="true" />
            Edit details
          </Button>
          <Button variant="outline" onClick={() => setPanel('password')}>
            <KeyRound size={16} aria-hidden="true" />
            Change event password
          </Button>
        </div>
        {share && (
          <div className="qr-panel share-panel">
            <div className="form-stack">
              <Field label="Check-in link" hint="This link stays the same. Check-in windows and passwords still apply.">
                <input readOnly value={link} onFocus={(e) => e.target.select()} />
              </Field>
              <div className="button-row">
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      toast.success('Link copied');
                    } catch {
                      toast.error('Could not copy. Select the link and copy it by hand.');
                    }
                  }}
                >
                  Copy link
                </Button>
                <Button variant="outline" asChild>
                  <a href={officerPaths.qr(share)} download="event-qr.png">
                    <Download size={16} aria-hidden="true" />
                    Download QR
                  </a>
                </Button>
              </div>
            </div>
            <img width={200} height={200} src={officerPaths.qr(share)} alt="Event check-in QR" />
          </div>
        )}
      </section>

      <RequirementPanel key={event.id} event={event} />

      <section className="panel" aria-labelledby="attendance-heading">
        <div className="section-heading">
          <h2 id="attendance-heading">Attendance</h2>
          <div className="button-row">
            <Button variant="outline" onClick={() => setPanel('add')}>
              <UserPlus size={17} aria-hidden="true" />
              Add missed attendance
            </Button>
            {data.attendance.length > 0 && (
              <Button variant="ghost" onClick={() => exportRows('attendance', data.attendance)}>
                <Download size={16} aria-hidden="true" />
                Export CSV
              </Button>
            )}
          </div>
        </div>
        <DataTable
          label="Attendance"
          rows={data.attendance}
          rowKey={(a) => a.id}
          empty={<p className="muted">No check-ins yet. New accepted check-ins appear here automatically.</p>}
          columns={[
            {
              header: 'Member',
              primary: true,
              cell: (a) => (
                <>
                  <strong>{a.display_name}</strong>
                  <div className="small muted">{a.email}</div>
                  {a.reason && <div className="small muted">{a.reason}</div>}
                </>
              ),
            },
            {header: 'Recorded', cell: (a) => formatTime(a.recorded_at)},
            {header: 'Points', numeric: true, cell: (a) => (a.revoked ? `0 of ${a.awarded_points}` : a.awarded_points)},
            {header: 'Entry', cell: (a) => (a.source === 'officer' ? 'Officer-added' : 'Member check-in')},
            {
              header: 'Status',
              cell: (a) => (
                <span className="badge-pair">
                  <Badge tone={a.revoked ? 'warning' : 'success'}>{a.revoked ? 'Revoked' : 'Valid'}</Badge>
                  {a.late && <Badge tone="warning">Late</Badge>}
                </span>
              ),
            },
            {
              header: 'Actions',
              actions: true,
              cell: (a) => (
                <>
                  <Button variant="outline" disabled={busy} onClick={() => setCorrection(a)}>
                    {a.revoked ? 'Restore credit' : 'Revoke credit'}
                  </Button>
                  {!a.revoked && (
                    <Button variant="ghost" disabled={busy} onClick={() => setRelabel(a)}>
                      {a.late ? 'Mark on time' : 'Mark late'}
                    </Button>
                  )}
                </>
              ),
            },
          ]}
        />
      </section>

      {panel === 'details' && <DetailsSheet event={event} onClose={() => setPanel(null)} run={run} />}
      {panel === 'password' && <PasswordSheet event={event} onClose={() => setPanel(null)} run={run} />}
      {panel === 'add' && (
        <AddAttendanceSheet
          event={event}
          members={Array.isArray(members.data) ? members.data : null}
          onClose={() => setPanel(null)}
          submit={(memberId, reason) => run(() => correct(`/api/officer/events/${id}/attendance`, {memberId, semesterId: semester, reason}), 'Attendance added')}
        />
      )}
      {relabel && (
        <LateSheet
          record={relabel}
          onClose={() => setRelabel(null)}
          submit={(reason) =>
            run(() => correct(`/api/officer/attendance/${relabel.id}/late`, {late: !relabel.late, reason}), relabel.late ? 'Marked on time' : 'Marked late')
          }
        />
      )}
      {correction && (
        <CorrectionSheet
          record={correction}
          onClose={() => setCorrection(null)}
          submit={(reason) =>
            run(
              () => correct(`/api/officer/attendance/${correction.id}/status`, {revoked: !correction.revoked, reason}),
              correction.revoked ? 'Credit restored' : 'Credit revoked',
            )
          }
        />
      )}
    </>
  );
}

type Run = (action: () => Promise<unknown>, success: string) => Promise<string>;

/** Member-facing details for an event: mandatory flag and location. Points, category and times stay as created. */
function DetailsSheet({event, onClose, run}: {event: EventRow; onClose: () => void; run: Run}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const late = f.get('lateAfter') ? new Date(String(f.get('lateAfter'))).toISOString() : null;
    const failed = await run(async () => {
      await setEventDetails(event.id, {mandatory: f.get('mandatory') === 'on', location: String(f.get('location') ?? '').trim() || null});
      if (late !== (event.late_after ? new Date(event.late_after).toISOString() : null)) await setEventLateAfter(event.id, late);
    }, 'Event details saved');
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }
  return (
    <Sheet open onClose={onClose} title="Edit event details" description="Points, category and times stay as created.">
      <form className="form-stack" onSubmit={save}>
        <Field label="Location" optional>
          <input name="location" maxLength={120} defaultValue={event.location ?? ''} />
        </Field>
        <label className="checkbox-label">
          <input type="checkbox" name="mandatory" defaultChecked={!!event.mandatory} />
          Mandatory event
        </label>
        <Field label="Late after" optional hint="Check-ins after this time are labeled Late. Must be inside the check-in window. Clear it for no late cutoff. Attendance already recorded keeps its label.">
          <input name="lateAfter" type="datetime-local" defaultValue={toLocalInput(event.late_after)} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Save event details</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function PasswordSheet({event, onClose, run}: {event: EventRow; onClose: () => void; run: Run}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const failed = await run(() => setEventPassword(event.id, password || null), password ? 'Password saved' : 'Password removed');
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="Event password"
      description={event.password_required ? 'This event has a password. Existing passwords are never displayed.' : 'This event has no password right now.'}
    >
      <form className="form-stack" onSubmit={save}>
        <Field label="New password" error={error} hint="Leave blank to remove password protection. Announce the password at the event.">
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={4} maxLength={72} />
        </Field>
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} className={!password && event.password_required ? 'button-danger' : undefined}>
            {password ? 'Save password' : 'Remove password'}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** For someone who attended but couldn't scan. Shows the point change before it is saved. */
function AddAttendanceSheet({event, members, onClose, submit}: {
  event: EventRow;
  members: MemberRow[] | null;
  onClose: () => void;
  submit: (memberId: string, reason: string) => Promise<string>;
}) {
  const [memberId, setMemberId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const member = members?.find((m) => m.id === memberId);
  const before = member ? Number(member[categoryKey(event.category ?? 'Service')]) : null;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const failed = await submit(memberId, String(new FormData(e.currentTarget).get('reason') ?? ''));
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Add missed attendance" description="Use when someone attended but could not check in. The record shows that an officer added it, and when.">
      <form className="form-stack" onSubmit={save}>
        <Field label="Member">
          <select name="memberId" required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="" disabled>
              {members ? 'Select a member' : 'Loading members…'}
            </option>
            {(members ?? [])
              .filter((m) => m.active)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name} ({m.email})
                </option>
              ))}
          </select>
        </Field>
        {member && before !== null && (
          <p className="change-preview">
            {member.display_name}'s {event.category} points: <strong>{before}</strong> → <strong>{before + event.points}</strong> (+{event.points})
          </p>
        )}
        <Field label="Reason" hint="Kept in the audit history.">
          <textarea name="reason" required maxLength={500} rows={3} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !members}>
            Add attendance (+{event.points} {event.category})
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Revoke or restore one member's credit for this event, with a required reason. The original record is kept. */
function CorrectionSheet({record, onClose, submit}: {record: Attendance; onClose: () => void; submit: (reason: string) => Promise<string>}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const restoring = record.revoked;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const failed = await submit(reason);
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${restoring ? 'Restore' : 'Revoke'} attendance: ${record.display_name}`}
      description={`Change: ${restoring ? '+' : '−'}${record.awarded_points} ${record.category} points. The original record is preserved.`}
    >
      <form className="form-stack" onSubmit={save}>
        <Field label="Reason" hint="Shown to the member with the correction.">
          <textarea required maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} className={restoring ? undefined : 'button-danger'}>
            {restoring ? 'Restore credit' : 'Revoke credit'}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Corrects the Late label on one attendance record. Points are not changed. */
function LateSheet({record, onClose, submit}: {record: Attendance; onClose: () => void; submit: (reason: string) => Promise<string>}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const failed = await submit(reason);
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${record.late ? 'Mark on time' : 'Mark late'}: ${record.display_name}`}
      description="Only the label changes. Points stay as recorded; use Revoke credit or a point adjustment to change credit."
    >
      <form className="form-stack" onSubmit={save}>
        <Field label="Reason" hint="Kept in the audit history.">
          <textarea required maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{record.late ? 'Mark on time' : 'Mark late'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
