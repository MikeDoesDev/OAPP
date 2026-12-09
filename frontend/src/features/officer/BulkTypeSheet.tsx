import {useState, type FormEvent} from 'react';
import {useSession} from '@/app/session';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {BULK_NO_TYPE, bulkType} from '@/features/officer/api';

const KEEP = '';
type MandatoryChoice = typeof KEEP | 'yes' | 'no';

/**
 * Bulk "Edit events" (spec decisions 17–19): a type (with points for point types) and/or mandatory on every selected
 * event. Each part defaults to "keep", so officers can make a batch of meetings mandatory without touching their
 * type or points. Nothing else changes. The server applies the same rules as a single edit.
 */
export function BulkTypeSheet({ids, checkedIn, onClose, onSaved}: {ids: string[]; checkedIn: number; onClose: () => void; onSaved: () => void}) {
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t));
  // A typeless check-in meeting is President/VP territory (events_all), like on the server.
  const canNoType = perms.canEventCategory(null);
  const [type, setType] = useState<string>(KEEP);
  const [mandatory, setMandatory] = useState<MandatoryChoice>(KEEP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const plural = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`;
  const count = plural(ids.length);
  const nothing = type === KEEP && mandatory === KEEP;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (nothing) return setError('Choose a type or a mandatory setting to change.');
    const points = isPointType(type) ? Number(new FormData(e.currentTarget).get('points')) : null;
    setBusy(true);
    setError('');
    try {
      const result = await bulkType({
        eventIds: ids,
        type: type === KEEP ? null : type,
        points,
        mandatory: mandatory === KEEP ? null : mandatory === 'yes',
      });
      const done =
        type === KEEP ? `${plural(result.updated)} marked ${mandatory === 'yes' ? 'mandatory' : 'not mandatory'}` : `${plural(result.updated)} updated`;
      const same = (result.unchanged ?? 0) > 0 ? `. ${result.unchanged} already matched` : '';
      const kept = result.withCheckIns > 0 ? `. ${result.withCheckIns} already had check-ins; those members keep their points` : '';
      toast.success(`${done}${same}${kept}.`);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Edit ${count}`}
      description="Change the type, mandatory, or both on every selected event. Whatever you leave on “keep” stays as each event has it."
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="Type" className="wide" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz have none.">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value={KEEP}>Keep each event’s type and points</option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
            {canNoType && <option value={BULK_NO_TYPE}>No type (attendance only)</option>}
          </select>
        </Field>
        {isPointType(type) && (
          <Field label="Points for each event" className="wide">
            <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
          </Field>
        )}
        <Field
          label="Mandatory"
          className="wide"
          hint={
            canNoType
              ? "Members who don't check in see a mandatory event as missed. Works with or without points."
              : "Members who don't check in see a mandatory event as missed. Meetings with no type are run by the President and VP."
          }
        >
          <select value={mandatory} onChange={(e) => setMandatory(e.target.value as MandatoryChoice)}>
            <option value={KEEP}>Keep as is</option>
            <option value="yes">Mandatory</option>
            <option value="no">Not mandatory</option>
          </select>
        </Field>
        {(type === BULK_NO_TYPE || mandatory === 'no') && (
          <p className="muted small wide">An event left with no type and not mandatory is on the calendar only: no check-in and no points.</p>
        )}
        {checkedIn > 0 && type !== KEEP && (
          <p className="muted small wide">
            {checkedIn} of the selected {checkedIn === 1 ? 'events already has' : 'events already have'} check-ins. Those members keep the points they
            got.
          </p>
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
          <Button disabled={busy || nothing}>{busy ? 'Saving…' : `Save ${count}`}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
