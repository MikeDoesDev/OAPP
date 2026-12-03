import {useState, type FormEvent} from 'react';
import {useSession} from '@/app/session';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {bulkType} from '@/features/officer/api';

/** Bulk "Edit events" (spec decisions 17–19): one type, and points for point types. Nothing else changes. */
export function BulkTypeSheet({ids, checkedIn, onClose, onSaved}: {ids: string[]; checkedIn: number; onClose: () => void; onSaved: () => void}) {
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t));
  const [type, setType] = useState<string>(types[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const count = `${ids.length} ${ids.length === 1 ? 'event' : 'events'}`;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const points = isPointType(type) ? Number(new FormData(e.currentTarget).get('points')) : null;
    setBusy(true);
    setError('');
    try {
      const result = await bulkType({eventIds: ids, type, points});
      toast.success(
        `${result.updated} ${result.updated === 1 ? 'event' : 'events'} updated` +
          (result.withCheckIns > 0 ? `. ${result.withCheckIns} already had check-ins; those members keep their points.` : ''),
      );
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={`Edit ${count}`} description="Sets the type and points on every selected event. Times, mandatory and everything else stay as they are.">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Type" className="wide" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz have none.">
          <select value={type} onChange={(e) => setType(e.target.value)} required>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) && (
          <Field label="Points for each event" className="wide">
            <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
          </Field>
        )}
        {checkedIn > 0 && (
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
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !type}>{busy ? 'Saving…' : `Save ${count}`}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
