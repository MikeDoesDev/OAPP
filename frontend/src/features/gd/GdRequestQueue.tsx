import {useState} from 'react';
import {Inbox} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {GD_STATUS_LABEL, decideGdRequest, gdRequestSummary, type GdRequest} from '@/features/gd/api';
import {calendarDay, dateOnly, formatTime, relativeTime} from '@/lib/format';

/**
 * Gladiator Dash requests to review (spec decision 14): waiting first, oldest first, then the last 30 days.
 * Shown in the Officer Portal (gd switch) and in the Workspace (GD Marketing and GD Logistics). The server checks both.
 */
export function GdRequestQueue({rows, error, refresh}: {rows: GdRequest[] | null; error: string; refresh: () => void}) {
  const toast = useToast();
  const [denying, setDenying] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING');
  const decided = (rows ?? []).filter((r) => r.status !== 'PENDING');
  const label = (r: GdRequest) => `${r.member_name}: ${gdRequestSummary(r)}`;

  async function decide(r: GdRequest, approve: boolean) {
    setBusy(true);
    setActionError('');
    try {
      await decideGdRequest(r.id, approve, approve ? null : note);
      toast.success(`${approve ? 'Approved' : 'Denied'}: ${label(r)}.`);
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
    <section className="panel" aria-labelledby="gd-request-queue">
      <div className="section-heading">
        <h2 id="gd-request-queue">Gladiator Dash requests</h2>
        {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}
      </div>
      <p className="muted small">Approving a call adds one; approving the Blitz marks it done; approving an activity counts it.</p>
      {(error || actionError) && <ErrorMessage message={error || actionError} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading Gladiator Dash requests" />}
      {rows && pending.length === 0 && (
        <EmptyState icon={Inbox} title="No requests waiting">
          New calls, Blitz runs and activities from members show up here, oldest first.
        </EmptyState>
      )}
      <ul className="entry-log queue">
        {pending.map((r) => (
          <li key={r.id}>
            <div className="request-head">
              <strong>{r.member_name}</strong>
              <span className="muted small">Sent {relativeTime(r.submitted_at)}</span>
            </div>
            <p className="queue-subject">
              <strong>{gdRequestSummary(r)}</strong> <span className="muted small">· {calendarDay(dateOnly(r.happened_on))}</span>
            </p>
            {r.details && <blockquote className="queue-reason">{r.details}</blockquote>}
            {denying === r.id ? (
              <form
                className="form-stack deny-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void decide(r, false);
                }}
              >
                <Field label="Reason for the member">
                  <textarea required maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
                </Field>
                <div className="button-row">
                  <Button disabled={busy || !note.trim()} className="button-danger">
                    Send denial
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setDenying(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="button-row decision-row">
                <Button disabled={busy} onClick={() => void decide(r, true)}>
                  Approve<span className="sr-only"> {label(r)}</span>
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setDenying(r.id);
                    setNote('');
                  }}
                >
                  Deny<span className="sr-only"> {label(r)}</span>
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
                  <span className="muted small">{gdRequestSummary(r)} · {calendarDay(dateOnly(r.happened_on))}</span>
                  <Badge tone={r.status === 'APPROVED' ? 'success' : 'danger'}>{GD_STATUS_LABEL[r.status]}</Badge>
                </div>
                <div className="small muted">
                  {r.decided_by_name ?? 'Reviewer'}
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
