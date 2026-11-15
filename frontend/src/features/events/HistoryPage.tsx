import {ClipboardList} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {ChangeHistory} from '@/features/officer/shared';
import {formatTime} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

type History = {
  id: string;
  title: string;
  category: string;
  awarded_points: number;
  recorded_at: string;
  revoked: boolean;
  source: string;
  reason?: string;
};

export function HistoryPage({semester}: {semester: string}) {
  const live = useLiveQuery<History[]>('/api/me/attendance?semesterId=' + semester);
  const changes = useLiveQuery<
    Array<{id: string; action: string; category: string; delta: number; reason: string; created_at: string}>
  >('/api/me/changes?semesterId=' + semester);
  const rows = live.data;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My attendance</h1>
          <p className="muted">Your attendance and any corrections affecting your points. Refreshes every 5 seconds.</p>
        </div>
      </div>
      {live.error && <ErrorMessage message={live.error} />}{' '}
      {rows === null ? (
        <p role="status">Loading attendance.</p>
      ) : (
        <section className="panel">
          {rows.length === 0 ? (
            <div className="empty">
              <ClipboardList size={32} />
              <h2>Your first event starts here</h2>
              <p className="muted">Scan the QR code at an event and confirm your attendance. Accepted credit will appear here.</p>
            </div>
          ) : (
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
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.title}</strong>
                        {r.reason && <div className="small muted">{r.reason}</div>}
                      </td>
                      <td>{r.category}</td>
                      <td>
                        {formatTime(r.recorded_at)}
                        <div className="small muted">{r.source === 'officer' ? 'Officer-added' : 'Member check-in'}</div>
                      </td>
                      <td>{r.revoked ? 0 : r.awarded_points}</td>
                      <td>{r.revoked ? 'Revoked' : 'Valid'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <section className="panel">
        <h2>Semester recap</h2>
        {rows && (
          <p>
            You attended <strong>{rows.filter((r) => !r.revoked).length} events</strong> and received{' '}
            <strong>{rows.filter((r) => !r.revoked).reduce((n, r) => n + r.awarded_points, 0)} event points</strong> this
            semester. Category adjustments are shown below and are included in My progress.
          </p>
        )}
        <h2>Point corrections</h2>
        {changes.error && <ErrorMessage message={changes.error} />}{' '}
        {changes.data ? <ChangeHistory changes={changes.data} /> : <p role="status">Loading corrections.</p>}
      </section>
    </>
  );
}
