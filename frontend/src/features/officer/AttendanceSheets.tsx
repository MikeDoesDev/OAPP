import {isPointType} from '@/features/events/types';
import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {setEventPassword, type Attendance, type EventRow, type MemberRow} from '@/features/officer/api';

/* The sheets an officer opens from an event's attendance page: password, missed attendance, credit and Late corrections. */

const categoryKey = (category: string) => category.toLowerCase() as 'service' | 'brotherhood' | 'leadership';

export type Run = (action: () => Promise<unknown>, success: string) => Promise<string>;

export function PasswordSheet({event, onClose, run}: {event: EventRow; onClose: () => void; run: Run}) {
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
export function AddAttendanceSheet({event, members, onClose, submit}: {
  event: EventRow;
  members: MemberRow[] | null;
  onClose: () => void;
  submit: (memberId: string, reason: string) => Promise<string>;
}) {
  const [memberId, setMemberId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const member = members?.find((m) => m.id === memberId);
  // Only the point types move a total; a Gladiator Dash or typeless check-in changes no points.
  const before = member && isPointType(event.category) ? Number(member[categoryKey(event.category!)]) : null;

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
export function CorrectionSheet({record, onClose, submit}: {record: Attendance; onClose: () => void; submit: (reason: string) => Promise<string>}) {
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
export function LateSheet({record, onClose, submit}: {record: Attendance; onClose: () => void; submit: (reason: string) => Promise<string>}) {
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
