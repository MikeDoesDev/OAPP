import {useSession} from '@/app/session';
import {useState} from 'react';
import {Inbox} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {decidePointRequest} from '@/features/officer/api';
import {REQUEST_STATUS, requestSubject, type PointRequest} from '@/features/events/PointRequests';
import {formatTime, relativeTime} from '@/lib/format';

export type QueueRequest = PointRequest & {member_name: string; member_email: string; decided_at?: string | null};

/** Officer review of member point requests: pending oldest first, then decisions from the last 30 days. */
export function PointRequestQueue({rows, error, refresh, title = 'Point requests'}: {rows: QueueRequest[] | null; error: string; refresh: () => void; title?: string}) {
  const toast = useToast();
  const [denying, setDenying] = useState<string | null>(null);
  const {perms} = useSession();
  const [note, setNote] = useState('');
  const [points, setPoints] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING');
  const decided = (rows ?? []).filter((r) => r.status !== 'PENDING');

  async function decide(r: QueueRequest, approve: boolean) {
    setBusy(true);
    setActionError('');
    try {
      const awarded = r.kind === 'OTHER' ? (points[r.id] ?? r.points) : r.points;
      await decidePointRequest(r.id, approve ? {approve: true, points: r.kind === 'OTHER' ? awarded : null, note: null} : {approve: false, points: null, note});
      toast.success(approve ? `Approved: +${awarded} ${r.category} for ${r.member_name}.` : `Denied: ${r.member_name}.`);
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
    <section className="panel" aria-labelledby="request-queue">
      <div className="section-heading">
        <h2 id="request-queue">{title}</h2>
        {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}
      </div>
      <p className="muted small">Approving adds normal, audited credit, the same as a manual correction. QR check-in stays the main way points are earned.</p>
      {(error || actionError) && <ErrorMessage message={error || actionError} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading requests" />}
      {rows && pending.length === 0 && (
        <EmptyState icon={Inbox} title="No requests waiting">
          When a member asks for points QR check-in couldn't capture, the request shows up here.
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
              <strong>{requestSubject(r)}</strong>
            </p>
            <blockquote className="queue-reason">{r.description}</blockquote>
            <p className="muted small">
              Requested {relativeTime(r.submitted_at)}
              {r.witness_name ? ` · Says ${r.witness_name} can confirm.` : ''}
            </p>
            {r.has_photo && (
              <a className="request-photo" href={'/api/point-requests/' + r.id + '/photo'} target="_blank" rel="noreferrer">
                <img src={'/api/point-requests/' + r.id + '/photo'} alt={'Proof from ' + r.member_name} loading="lazy" />
              </a>
            )}
            {!(perms.canDecide(r.category)) ? (
              <p className="muted small">Your position doesn't include deciding {r.category} point requests.</p>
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
              <div className="decision-row">
                {r.kind === 'OTHER' ? (
                  <label className="inline-label">
                    Points to award
                    <input
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      value={points[r.id] ?? r.points}
                      onChange={(e) => setPoints((p) => ({...p, [r.id]: Math.max(1, Math.min(10, Number(e.target.value) || 1))}))}
                    />
                  </label>
                ) : (
                  <span className="small muted award-note">
                    Awards the event's {r.points} {r.category} {r.points === 1 ? 'point' : 'points'}.
                  </span>
                )}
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
                  <span className="muted small">{requestSubject(r)}</span>
                  <Badge tone={REQUEST_STATUS[r.status].tone}>{r.status === 'APPROVED' ? `+${r.approved_points} approved` : REQUEST_STATUS[r.status].label}</Badge>
                </div>
                <div className="small">{r.description}</div>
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
