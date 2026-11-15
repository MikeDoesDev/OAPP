import {useState} from 'react';
import {Button} from '@/components/ui/button';
import type {AbsenceRow} from '@/features/officer/types';
import {api} from '@/lib/api';
import {formatTime as time} from '@/lib/format';

/** Officer review of excused-absence requests: pending first, then decisions from the last 30 days. */
export function AbsenceQueue({rows, error, refresh}: {rows: AbsenceRow[] | null; error: string; refresh: () => void}) {
  const [denying, setDenying] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING');
  const decided = (rows ?? []).filter((r) => r.status !== 'PENDING');

  async function decide(r: AbsenceRow, approve: boolean) {
    setBusy(true);
    setActionError('');
    setMessage('');
    try {
      await api.post('/api/officer/absences/' + r.id + '/decide', {approve, note: approve ? null : note});
      setMessage(`${approve ? 'Approved' : 'Denied'}: ${r.member_name}, ${r.title}.`);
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
        <h2 id="absence-queue">Excused absence requests</h2>
      </div>
      <p className="muted small">
        Approving keeps a missed mandatory event from counting against the member. It never adds points.
      </p>
      {(error || actionError) && (
        <p className="notice error" role="alert">
          {error || actionError}
        </p>
      )}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      {rows && pending.length === 0 && <p className="muted">No pending requests.</p>}
      <ul className="entry-log">
        {pending.map((r) => (
          <li key={r.id}>
            <div className="request-head">
              <strong>{r.member_name}</strong>
              <span className="muted small">{r.member_email}</span>
            </div>
            <div>
              <strong>{r.title}</strong>{' '}
              <span className="muted small">
                · {time(r.opens_at)} · requested {time(r.submitted_at)}
              </span>
            </div>
            <p className="small">{r.reason}</p>
            {r.attended && (
              <p className="notice small">This member has attendance for the event, so it already counts as attended.</p>
            )}
            {denying === r.id ? (
              <form
                className="correction-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void decide(r, false);
                }}
              >
                <label>
                  Reason for denying (shown to the member)
                  <textarea required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <div>
                  <Button disabled={busy}>Deny request</Button>{' '}
                  <Button type="button" variant="ghost" onClick={() => setDenying(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div>
                <Button disabled={busy} onClick={() => void decide(r, true)}>
                  Approve
                </Button>{' '}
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
                    {r.title} · {time(r.opens_at)}
                  </span>
                  <span className={'status ' + (r.status === 'APPROVED' ? 'success' : 'danger')}>
                    {r.status === 'APPROVED' ? 'Approved' : 'Denied'}
                  </span>
                </div>
                <div className="small">{r.reason}</div>
                <div className="small muted">
                  {r.decided_by_name}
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
