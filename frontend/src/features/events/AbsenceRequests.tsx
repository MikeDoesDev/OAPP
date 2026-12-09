import {useState} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {withdrawAbsence, type AbsenceRequest} from '@/features/events/api';
import {relativeTime, shortDate} from '@/lib/format';

const REQUEST_LABEL: Record<AbsenceRequest['status'], {label: string; tone: Tone}> = {
  PENDING: {label: 'Pending', tone: 'warning'},
  APPROVED: {label: 'Approved', tone: 'success'},
  DENIED: {label: 'Denied', tone: 'danger'},
  WITHDRAWN: {label: 'Withdrawn', tone: 'neutral'},
};

/** The member's own excuse requests with their status, the officer's note, and Withdraw while pending. */
export function AbsenceRequests({requests, error, onChange}: {requests: AbsenceRequest[] | null; error: string; onChange: () => void}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!error && (!requests || requests.length === 0)) return null;

  async function withdraw(r: AbsenceRequest) {
    const yes = await confirm({
      title: 'Withdraw this request?',
      body: `Your excuse request for ${r.title} will be withdrawn. You can send a new one later.`,
      confirmLabel: 'Withdraw',
    });
    if (!yes) return;
    setBusy(true);
    try {
      await withdrawAbsence(r.id);
      toast.success('Withdrawn');
      onChange();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="my-absences">
      <h2 id="my-absences">My absence requests</h2>
      {error && <ErrorMessage message={error} />}
      <ul className="entry-log">
        {requests?.map((r) => (
          <li key={r.id}>
            <div className="request-head">
              <strong>{r.title}</strong>
              <span className="muted small"> · {shortDate(r.opens_at)}</span>
              <Badge tone={REQUEST_LABEL[r.status].tone}>{REQUEST_LABEL[r.status].label}</Badge>
            </div>
            <div className="small">{r.reason}</div>
            <div className="small muted">Sent {relativeTime(r.submitted_at)}</div>
            {r.decision_note && (
              <div className="small muted">
                {r.decided_by_name ?? 'Officer'}: {r.decision_note}
              </div>
            )}
            {r.status === 'PENDING' && (
              <Button variant="quiet" disabled={busy} onClick={() => void withdraw(r)}>
                Withdraw
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
