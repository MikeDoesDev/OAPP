import {useState} from 'react';
import {Inbox} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {DownloadCsv} from '@/components/DownloadCsv';
import {Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ReimbursementCard} from '@/features/finance/ReimbursementCard';
import {decideReimbursement, financePaths, formatCents, markReimbursementPaid, type Reimbursement} from '@/features/finance/api';

type Open = {id: string; kind: 'deny' | 'pay'} | null;

/**
 * Officer Portal → Requests → Reimbursements (finance switch; server: MemberAccess.finance).
 * Submitted → Approved → Paid, or Submitted → Denied. Waiting first, then approved and not yet paid, both oldest first;
 * then the last 90 days. Nobody acts on their own request (the server refuses it too).
 */
export function ReimbursementQueue({rows, error, refresh}: {rows: Reimbursement[] | null; error: string; refresh: () => void}) {
  const {member} = useSession();
  const toast = useToast();
  const [open, setOpen] = useState<Open>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const waiting = (rows ?? []).filter((r) => r.status === 'PENDING');
  const toPay = (rows ?? []).filter((r) => r.status === 'APPROVED');
  const finished = (rows ?? []).filter((r) => r.status === 'PAID' || r.status === 'DENIED');
  const label = (r: Reimbursement) => `${r.member_name}: ${formatCents(r.amount_cents)} for ${r.purpose}`;

  async function act(r: Reimbursement, what: 'approve' | 'deny' | 'pay') {
    setBusy(true);
    setActionError('');
    try {
      if (what === 'pay') await markReimbursementPaid(r.id, note.trim() || null);
      else await decideReimbursement(r.id, what === 'approve', what === 'deny' ? note.trim() : null);
      toast.success(`${what === 'approve' ? 'Approved' : what === 'deny' ? 'Denied' : 'Marked paid'}: ${label(r)}.`);
      setOpen(null);
      setNote('');
      refresh();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const start = (id: string, kind: 'deny' | 'pay') => {
    setOpen({id, kind});
    setNote('');
    setActionError('');
  };

  function actions(r: Reimbursement) {
    if (r.member_id === member.id) return <p className="muted small">Someone else with the finance switch reviews your own request.</p>;
    if (open?.id === r.id && open.kind === 'deny') {
      return (
        <form className="form-stack deny-form" onSubmit={(e) => { e.preventDefault(); void act(r, 'deny'); }}>
          <Field label="Reason for the member">
            <textarea required maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </Field>
          <div className="button-row">
            <Button disabled={busy || !note.trim()} className="button-danger">Send denial</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
          </div>
        </form>
      );
    }
    if (open?.id === r.id && open.kind === 'pay') {
      return (
        <form className="form-stack deny-form" onSubmit={(e) => { e.preventDefault(); void act(r, 'pay'); }}>
          <Field label="Note for the member" optional hint="For example: Venmo sent 12/8.">
            <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} autoFocus autoComplete="off" />
          </Field>
          <div className="button-row">
            <Button disabled={busy}>Confirm paid</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
          </div>
        </form>
      );
    }
    if (r.status === 'PENDING') {
      return (
        <div className="button-row decision-row">
          <Button disabled={busy} onClick={() => void act(r, 'approve')}>Approve<span className="sr-only"> {label(r)}</span></Button>
          <Button variant="outline" disabled={busy} onClick={() => start(r.id, 'deny')}>Deny<span className="sr-only"> {label(r)}</span></Button>
        </div>
      );
    }
    if (r.status === 'APPROVED') {
      return (
        <div className="button-row decision-row">
          <Button disabled={busy} onClick={() => start(r.id, 'pay')}>Mark paid<span className="sr-only"> {label(r)}</span></Button>
        </div>
      );
    }
    return null;
  }

  return (
    <section className="panel" aria-labelledby="reimbursement-queue">
      <div className="section-heading">
        <h2 id="reimbursement-queue">Reimbursements</h2>
        {waiting.length + toPay.length > 0 && <Badge tone="warning">{waiting.length + toPay.length} to do</Badge>}
        <DownloadCsv href={financePaths.queueCsv} />
      </div>
      <p className="muted small">Approve or deny each request, then mark it paid once you've sent the money.</p>
      {(error || actionError) && <ErrorMessage message={error || actionError} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading reimbursements" />}
      {rows && waiting.length + toPay.length === 0 && (
        <EmptyState icon={Inbox} title="Nothing to do">New requests from members show up here, oldest first.</EmptyState>
      )}
      <div className="money-list rows">
        {[...waiting, ...toPay].map((r) => (
          <ReimbursementCard key={r.id} r={r}>{actions(r)}</ReimbursementCard>
        ))}
      </div>
      {finished.length > 0 && (
        <details>
          <summary>Recent ({finished.length})</summary>
          <div className="money-list rows">
            {finished.map((r) => <ReimbursementCard key={r.id} r={r} />)}
          </div>
        </details>
      )}
    </section>
  );
}
