import {useSession} from '@/app/session';
import {useState} from 'react';
import {Inbox} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {decideAbsence, type AbsenceRow} from '@/features/officer/api';
import {formatTime, relativeTime} from '@/lib/format';

/** Officer review of excused-absence requests: pending first, then decisions from the last 30 days. */
export function AbsenceQueue({rows, error, refresh, title = 'Excused absence requests'}: {rows: AbsenceRow[] | null; error: string; refresh: () => void; title?: string}) {
  const toast = useToast();
  const [denying, setDenying] = useState<string | null>(null);
  const {perms} = useSession();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING');
  const decided = (rows ?? []).filter((r) => r.status !== 'PENDING');

  async function decide(r: AbsenceRow, approve: boolean) {
    setBusy(true);
    setActionError('');
    try {
      await decideAbsence(r.id, approve, approve ? null : note);
      toast.success(`${approve ? 'Approved' : 'Denied'}: ${r.member_name}, ${r.title}.`);
      setDenying(null);
      setNote('');
      refresh();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="absence-queue">
      <div className="section-heading">
        <h2 id="absence-queue">{title}</h2>
        {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}
      </div>
      <p className="muted small">Approving keeps a missed mandatory event from counting against the member. It never adds points.</p>
      {(error || actionError) && <ErrorMessage message={error || actionError} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading requests" />}
      {rows && pending.length === 0 && (
        <EmptyState icon={Inbox} title="No requests waiting">
          New excuse requests from members show up here, oldest first.
        </EmptyState>
      )}
      <ul className="entry-log queue">
        {pending.map((r) => (
          <li key={r.id}>
            <div className="request-head">
              <strong>{r.member_name}</strong>
              <span className="muted small">{r.member_email}</span>
            </div>
            <p className="queue-subject">
              <strong>{r.title}</strong> <span className="muted small">· {formatTime(r.opens_at)}</span>
            </p>
            <blockquote className="queue-reason">{r.reason}</blockquote>
            <p className="muted small">Requested {relativeTime(r.submitted_at)}</p>
            {r.attended && <p className="notice small">This member has attendance for the event, so it already counts as attended.</p>}
            {!perms.canDecideArea(r.category) ? (
              <p className="muted small">Absences for this event go to {r.category ? `the ${r.category} chair` : 'the President and VP'}.</p>
            ) : denying === r.id ? (
              <form
                className="form-stack deny-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void decide(r, false);
                }}
              >
                <Field label="Reason for denying (shown to the member)">
                  <textarea required maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
                </Field>
                <div className="button-row">
                  <Button disabled={busy} className="button-danger">
                    Deny request
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setDenying(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="button-row decision-row">
                <Button disabled={busy} onClick={() => void decide(r, true)}>
                  Approve
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setDenying(r.id);
                    setNote('');
                  }}
                >
                  Deny
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {decided.length > 0 && (
        <details>
          <summary>Recent decisions ({decided.length})</summary>
          <ul className="entry-log">
            {decided.map((r) => (
              <li key={r.id}>
                <div className="request-head">
                  <strong>{r.member_name}</strong>
                  <span className="muted small">
                    {r.title} · {formatTime(r.opens_at)}
                  </span>
                  <Badge tone={r.status === 'APPROVED' ? 'success' : 'danger'}>{r.status === 'APPROVED' ? 'Approved' : 'Denied'}</Badge>
                </div>
                <div className="small">{r.reason}</div>
                <div className="small muted">
                  {r.decided_by_name ?? 'Officer'}
                  {r.decided_at ? ' · ' + formatTime(r.decided_at) : ''}
                  {r.decision_note ? `: ${r.decision_note}` : ''}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
