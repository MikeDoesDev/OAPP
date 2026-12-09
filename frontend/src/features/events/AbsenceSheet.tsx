import {useState, type FormEvent} from 'react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {requestAbsence, type MemberEvent} from '@/features/events/api';

/** Form to ask officers to excuse a mandatory event. Opens as a bottom sheet on phones. */
export function AbsenceSheet({event, open, onClose, onSent}: {event: MemberEvent; open: boolean; onClose: () => void; onSent: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await requestAbsence(event.id, String(new FormData(e.currentTarget).get('reason') ?? ''));
      toast.success('Request submitted');
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Request an excused absence"
      description="An officer approves or denies it. An excused absence doesn't count as missed, and it doesn't add points."
    >
      <form className="form-stack" onSubmit={submit}>
        <Field label={`Why will you miss ${event.title}?`} error={error}>
          <textarea name="reason" required maxLength={1000} rows={4} placeholder="Be specific. Officers review every request." />
        </Field>
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
