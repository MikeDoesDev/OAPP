import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {REQUEST_STATUS, requestSubject, type PointRequest} from '@/features/progress/PointRequests';

export type QueueRequest = PointRequest & {member_name: string; member_email: string};

const ZONE = 'America/Chicago';
const when = (iso: string) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, dateStyle: 'medium', timeStyle: 'short'}).format(new Date(iso));

/** Officer review of member point requests: pending oldest first, then decisions from the last 30 days. */
export function PointRequestQueue({rows, error, refresh}: {rows: QueueRequest[] | null; error: string; refresh: () => void}) {
  const [denying, setDenying] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [points, setPoints] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter(r => r.status === 'PENDING');
  const decided = (rows ?? []).filter(r => r.status !== 'PENDING');

  async function decide(r: QueueRequest, approve: boolean) {
    setBusy(true);
    setActionError('');
    setMessage('');
    try {
      const awarded = r.kind === 'OTHER' ? (points[r.id] ?? r.points) : r.points;
      await api.post('/api/officer/point-requests/' + r.id + '/decide',
        approve ? {approve: true, points: r.kind === 'OTHER' ? awarded : null, note: null} : {approve: false, points: null, note});
      setMessage(approve ? `Approved: +${awarded} ${r.category} for ${r.member_name}.` : `Denied: ${r.member_name}.`);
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
      <h2 id="request-queue">Point requests</h2>
      <p className="muted small">Approving adds normal, audited credit, the same as a manual correction. QR check-in stays the main way points are earned.</p>
      {(error || actionError) && <p className="notice error" role="alert">{error || actionError}</p>}
      {message && <p className="notice success" role="status">{message}</p>}
      {rows && pending.length === 0 && <p className="muted">No pending requests.</p>}
      <ul className="entry-log">
        {pending.map(r => (
          <li key={r.id}>
            <div className="request-head"><strong>{r.member_name}</strong><span className="muted small">{r.member_email}</span></div>
            <div><strong>{requestSubject(r)}</strong> <span className="muted small">· requested {when(r.submitted_at)}</span></div>
            <p className="small">{r.description}</p>
            {r.witness_name && <p className="small muted">Says {r.witness_name} can confirm.</p>}
            {r.has_photo && (
              <a className="request-photo" href={'/api/point-requests/' + r.id + '/photo'} target="_blank" rel="noreferrer">
                <img src={'/api/point-requests/' + r.id + '/photo'} alt={'Proof from ' + r.member_name} loading="lazy"/>
              </a>
            )}
            {denying === r.id ? (
              <form className="correction-form" onSubmit={e => { e.preventDefault(); void decide(r, false); }}>
                <label>Reason for denying (shown to the member)<textarea required maxLength={500} value={note} onChange={e => setNote(e.target.value)}/></label>
                <div><Button disabled={busy}>Deny request</Button> <Button type="button" variant="ghost" onClick={() => setDenying(null)}>Cancel</Button></div>
              </form>
            ) : (
              <div className="decision-row">
                {r.kind === 'OTHER' ? (
                  <label className="inline-label">Points to award
                    <input type="number" min={1} max={10} step={1} value={points[r.id] ?? r.points}
                      onChange={e => setPoints(p => ({...p, [r.id]: Math.max(1, Math.min(10, Number(e.target.value) || 1))}))}/>
                  </label>
                ) : <span className="small muted">Awards the event's {r.points} {r.category} {r.points === 1 ? 'point' : 'points'}.</span>}
                <Button disabled={busy} onClick={() => void decide(r, true)}>Approve</Button>
                <Button variant="outline" disabled={busy} onClick={() => { setDenying(r.id); setNote(''); }}>Deny</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {decided.length > 0 && (
        <details>
          <summary>Recent decisions ({decided.length})</summary>
          <ul className="entry-log">
            {decided.map(r => (
              <li key={r.id}>
                <div className="request-head">
                  <strong>{r.member_name}</strong>
                  <span className="muted small">{requestSubject(r)}</span>
                  <span className={'status ' + REQUEST_STATUS[r.status].tone}>
                    {r.status === 'APPROVED' ? `+${r.approved_points} approved` : REQUEST_STATUS[r.status].label}
                  </span>
                </div>
                <div className="small">{r.description}</div>
                <div className="small muted">{r.decided_by_name}{r.decision_note ? `: ${r.decision_note}` : ''}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
