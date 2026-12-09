import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {createEvent, shareEvent} from '@/features/officer/api';
import {readRequirement, RequirementFields, saveRequirement, type RequirementInput} from '@/features/officer/RequirementPanel';

/** The Create an event sheet: details, check-in window, password and an optional point requirement. */
export function CreateEventSheet({semester, onClose, onCreated}: {
  semester: string;
  onClose: () => void;
  /** requirementError is set when the event was created but its point requirement could not be saved. */
  onCreated: (result: {id: string; token: string; title: string}, restricted: boolean, requirementError: string | null) => void;
}) {
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t));
  /** A typeless (attendance-only) event, like a chapter meeting, is President/VP territory (events_all). */
  const allowNone = perms.canEventCategory(null);
  const [type, setType] = useState<string>(types[0] ?? '');
  const [protect, setProtect] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const [opensAt, setOpensAt] = useState('');
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [timeError, setTimeError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const opens = new Date(String(f.get('opensAt')));
    const closes = new Date(String(f.get('closesAt')));
    if (!(closes > opens)) {
      setTimeError('Check-in must close after it opens.');
      return;
    }
    const starts = separate ? new Date(String(f.get('startsAt'))) : null;
    const ends = separate ? new Date(String(f.get('endsAt'))) : null;
    if (starts && ends && !(ends > starts)) {
      setTimeError('The event has to end after it starts.');
      return;
    }
    setTimeError('');
    // Check the requirement before creating anything, so a mistake never leaves an event half set up.
    let requirement: RequirementInput | null = null;
    if (restrict) {
      const read = readRequirement(f, opensAt ? opensAt.slice(0, 10) : null);
      if (typeof read === 'string') {
        setError(read);
        return;
      }
      requirement = read;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createEvent({
          title: String(f.get('title')),
          semesterId: semester,
          category: type || null,
          points: isPointType(type) ? Number(f.get('points')) : 0,
          opensAt: opens.toISOString(),
          closesAt: closes.toISOString(),
          password: protect ? String(f.get('password')) : null,
          mandatory: f.get('mandatory') === 'on',
          location: String(f.get('location') ?? '').trim() || null,
          lateAfter: f.get('lateAfter') ? new Date(String(f.get('lateAfter'))).toISOString() : null,
          startsAt: starts ? starts.toISOString() : null,
          endsAt: ends ? ends.toISOString() : null,
        });
      let requirementError: string | null = null;
      if (requirement) {
        try {
          await saveRequirement(created.id, requirement);
        } catch (err) {
          requirementError = (err as Error).message;
        }
      }
      // Hand out the event's lasting link, the same one its page shows later. The one-time token from creation
      // still works, so it's the fallback if this lookup fails.
      const token = await shareEvent(created.id).then((s) => s.token, () => created.token);
      onCreated({id: created.id, token, title: String(f.get('title'))}, !!requirement, requirementError);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title="Create an event" description="Members check in by scanning the event's QR code during the check-in window.">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Event name" className="wide">
          <input name="title" required maxLength={160} />
        </Field>
        <Field label="Type" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz have none.">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {allowNone && <option value="">None (attendance only)</option>}
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) ? (
          <Field label="Points">
            <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
          </Field>
        ) : (
          <p className="muted small">No points. Check-ins still count toward attendance.</p>
        )}
        <Field label="Check-in opens">
          <input name="opensAt" type="datetime-local" required value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
        </Field>
        <Field label="Check-in closes" error={timeError}>
          <input name="closesAt" type="datetime-local" required />
        </Field>
        <Field label="Late after" optional hint="Members who check in after this time are labeled Late. Leave blank for no late cutoff.">
          <input name="lateAfter" type="datetime-local" />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} />
          The event itself runs at a different time than check-in
        </label>
        {separate && (
          <>
            <Field label="Event starts" hint="Shown on the calendar. Check-in can open up to a day before.">
              <input name="startsAt" type="datetime-local" required />
            </Field>
            <Field label="Event ends">
              <input name="endsAt" type="datetime-local" required />
            </Field>
          </>
        )}
        <p className="muted small wide">Enter times in your device’s local timezone. Saved times display in Central Time.</p>
        <Field label="Location" optional className="wide">
          <input name="location" maxLength={120} placeholder="e.g. Rudder Plaza" />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" name="mandatory" />
          <span>
            Mandatory event
            <span className="small muted check-hint">Members who don't attend see it as missed. Works with or without points.</span>
          </span>
        </label>
        <label className="checkbox-label wide">
          <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} />
          Require check-in password
        </label>
        {protect && (
          <Field label="Event password" className="wide" hint="Announce this at the event. It is not included in the QR code.">
            <input name="password" type="password" minLength={4} maxLength={72} autoComplete="new-password" required />
          </Field>
        )}
        <label className="checkbox-label wide">
          <input type="checkbox" checked={restrict} onChange={(e) => setRestrict(e.target.checked)} />
          <span>
            Limit to members who reach a point bar
            <span className="small muted check-hint">For events like Semi: members need a number of points by a date.</span>
          </span>
        </label>
        {restrict && (
          <fieldset className="wide requirement-fields">
            <legend>Point requirement</legend>
            <div className="form-grid">
              <RequirementFields eventDay={opensAt ? opensAt.slice(0, 10) : null} />
            </div>
          </fieldset>
        )}
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Creating event…' : 'Create event and QR'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
