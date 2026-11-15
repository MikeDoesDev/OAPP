import {useState, type FormEvent} from 'react';
import {ArrowLeft} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {ChangeHistory} from '@/features/events/ChangeHistory';
import {LiveStatus, useCorrections} from '@/features/officer/shared';
import type {MemberDetail} from '@/features/officer/types';
import {formatTime as time} from '@/lib/format';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** One member for officers: totals, an audited point adjustment, attendance and correction history. */
export function MemberPoints({id, semester}: {id: string; semester: string}) {
  const live = useLiveQuery<MemberDetail>('/api/officer/members/' + id + '?semesterId=' + semester);
  const [category, setCategory] = useState('Service'),
    [delta, setDelta] = useState(''),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const correct = useCorrections();
  const before = live.data?.progress.categories[category].earned ?? 0;
  const amount = Number(delta);
  const after = before + amount;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Change ${live.data?.member.display_name}'s ${category} points from ${before} to ${after}?`)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await correct('/api/officer/adjustments', {memberId: id, semesterId: semester, category, delta: amount, reason});
      setDelta('');
      setReason('');
      setMessage('Point adjustment saved.');
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button variant="ghost" asChild>
        <Link to="/officer/members">
          <ArrowLeft size={17} />
          Back to member points
        </Link>
      </Button>
      <LiveStatus {...live} />
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      {live.data && (
        <>
          <section className="panel">
            <h2>{live.data.member.display_name}</h2>
            <p className="muted">{live.data.member.email}</p>
            <div className="member-summary">
              {Object.entries(live.data.progress.categories).map(([name, p]) => (
                <p key={name}>
                  <strong>{name}</strong> {p.earned} / {p.required}
                </p>
              ))}
            </div>
            <form className="correction-form" onSubmit={submit}>
              <h3>Adjust category points</h3>
              <p className="muted small">For a specific missed or incorrect event, use its attendance view instead.</p>
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option>Service</option>
                  <option>Brotherhood</option>
                  <option>Leadership</option>
                </select>
              </label>
              <label>
                Point change
                <input
                  type="number"
                  min={-1000}
                  max={1000}
                  step={1}
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  placeholder="e.g. 2 or -1"
                  required
                />
              </label>
              <p>
                Before: <strong>{before}</strong> → After: <strong>{after}</strong> {category} points
              </p>
              <label>
                Reason
                <textarea required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <Button disabled={busy || !delta || amount === 0 || after < 0}>
                {busy ? 'Saving correction…' : 'Confirm point adjustment'}
              </Button>
            </form>
          </section>
          <section className="panel">
            <h2>Attendance history</h2>
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Category</th>
                    <th>Recorded at</th>
                    <th>Points</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {live.data.attendance.map((a) => (
                    <tr key={a.id}>
                      <td>{a.title}</td>
                      <td>{a.category}</td>
                      <td>
                        {time(a.recorded_at)}
                        <div className="small muted">{a.source === 'officer' ? 'Officer-added' : 'Member check-in'}</div>
                      </td>
                      <td>{a.revoked ? 0 : a.awarded_points}</td>
                      <td>{a.revoked ? 'Revoked' : 'Valid'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {live.data.attendance.length === 0 && <p className="muted">No attendance recorded.</p>}
          </section>
          <section className="panel">
            <h2>Correction history</h2>
            <ChangeHistory changes={live.data.changes} />
          </section>
        </>
      )}
    </>
  );
}
