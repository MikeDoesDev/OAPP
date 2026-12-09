import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {updateMemberGd} from '@/features/officer/api';
import type {GdStatus} from '@/features/progress/api';

/** Officer form for one member's Gladiator Dash record. A reason is required and saved in the audit log. */
export function GdSheet({memberId, memberName, semester, gd, onClose, onSaved}: {
  memberId: string;
  memberName: string;
  semester: string;
  gd: GdStatus;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [calls, setCalls] = useState(String(gd.calls));
  const [blitz, setBlitz] = useState(gd.blitz);
  const [done, setDone] = useState<Set<string>>(() => new Set(gd.legacyActivities.filter((a) => a.done).map((a) => a.id)));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function toggle(id: string, checked: boolean) {
    setDone((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await updateMemberGd(memberId, semester, {calls: Number(calls), blitz, activityIds: [...done], reason});
      toast.success('Gladiator Dash saved');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={`Gladiator Dash: ${memberName}`} description={`Needs ${gd.callsRequired} calls, the Sponsorship Blitz and ${gd.activitiesRequired} qualifying activities. Approving members' requests updates this for you.`}>
      <form className="form-stack" onSubmit={submit}>
        <Field label="Calls made" hint={`Required: ${gd.callsRequired}`}>
          <input type="number" min={0} max={1000} step={1} value={calls} onChange={(e) => setCalls(e.target.value)} required />
        </Field>
        <label className="checkbox-label">
          <input type="checkbox" checked={blitz} onChange={(e) => setBlitz(e.target.checked)} />
          Sponsorship Blitz completed
        </label>
        {gd.legacyActivities.length > 0 && (
          <fieldset className="check-group">
            <legend>Old activity list</legend>
            <p className="muted small">Activities now come from Gladiator Dash check-ins and approved requests. These are from the list used before.</p>
            {gd.legacyActivities.map((a) => (
              <label key={a.id} className="checkbox-label">
                <input type="checkbox" checked={done.has(a.id)} disabled={!a.active && !a.done} onChange={(e) => toggle(a.id, e.target.checked)} />
                {a.name}
                {!a.active && <span className="muted small"> (retired)</span>}
              </label>
            ))}
          </fieldset>
        )}
        <Field label="Reason" hint="Kept in the audit history, e.g. who confirmed it.">
          <textarea required maxLength={500} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Saving…' : 'Save Gladiator Dash'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
