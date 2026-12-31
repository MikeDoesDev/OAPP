import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Badge, DataTable} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {calendarDay} from '@/lib/format';
import {amountText, type Challenge, type LogEntry} from '@/features/group/challengeModel';

/** Leadership Officer review of every entry in a challenge. Shows challenge entries only, never personal goals. */
export function ChallengeReview({challenge: c, onChange}: {challenge: Challenge; onChange: () => void}) {
  const [open, setOpen] = useState(false);
  const review = useLiveQuery<LogEntry[]>(open ? '/api/leadership/challenges/' + c.id + '/review' : null, CALM);
  const [removing, setRemoving] = useState<LogEntry | null>(null);
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirmRemoval(e: FormEvent) {
    e.preventDefault();
    if (!removing) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/leadership/challenge-logs/' + removing.id + '/remove', {reason});
      setRemoving(null);
      setReason('');
      toast.success('Entry removed.');
      review.refresh();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Review entries (Leadership Officer)</summary>
      {(error || review.error) && <p className="notice error" role="alert">{error || review.error}</p>}
      {review.data?.length === 0 && <p className="muted">No entries yet.</p>}
      {review.data && review.data.length > 0 && (
        <DataTable
          label={'Entries for ' + c.title}
          rows={review.data}
          rowKey={l => l.id}
          columns={[
            {header: 'Member', primary: true, cell: l => <>{l.display_name}{l.note && <div className="small muted">{l.note}</div>}</>},
            {header: 'Group', cell: l => l.group_name},
            {header: 'Date', cell: l => calendarDay(l.entry_date)},
            {header: 'Entry', cell: l => amountText(c, l.amount)},
            {header: 'Status', cell: l => l.voided_at ? <span><Badge tone="warning">Removed</Badge> <span className="small muted">{l.void_reason}</span></span> : <Badge tone="success">Counted</Badge>},
            {header: 'Actions', actions: true, cell: l => !l.voided_at ? (
              <Button variant="secondary" disabled={busy} onClick={() => { setRemoving(l); setReason(''); setError(''); }}>Remove</Button>
            ) : null},
          ]}
        />
      )}
      {removing && (
        <Sheet open onClose={() => setRemoving(null)} title={`Remove ${removing.display_name}'s entry from ${calendarDay(removing.entry_date)}`}
          description="The entry stops counting but stays visible to their group with your reason.">
          <form className="form-stack" onSubmit={confirmRemoval}>
            <div className="field">
              <label htmlFor={'remove-reason-' + c.id}>Reason</label>
              <textarea id={'remove-reason-' + c.id} required maxLength={500} rows={3} value={reason} onChange={e => setReason(e.target.value)}/>
            </div>
            {error && <p className="notice error" role="alert">{error}</p>}
            <footer className="modal-foot">
              <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button disabled={busy} variant="destructive">Confirm removal</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </details>
  );
}
