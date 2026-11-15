import {useRef} from 'react';
import type {Change, MemberRow} from '@/features/officer/types';
import {paceLabel, type PaceStatus} from '@/features/progress/Pace';
import {api} from '@/lib/api';
import {formatTime as time} from '@/lib/format';

/** Downloads rows as a CSV that opens cleanly in Excel and Google Sheets (formula characters are neutralized). */
export function exportRows(name: string, rows: Record<string, unknown>[]) {
  const keys = Array.from(new Set(rows.flatMap(Object.keys)));
  const cell = (v: unknown) =>
    '"' +
    String(v ?? '')
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const blob = new Blob(
    ['\ufeff' + [keys.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n')],
    {type: 'text/csv;charset=utf-8'},
  );
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Updated 2:06 PM" line for live officer views, or a warning when refreshes are failing. */
export function LiveStatus({error, updatedAt}: {error: string; updatedAt: Date | null}) {
  return (
    <div className="live-status" role="status">
      {error ? (
        <p className="notice error">Updates paused or delayed: {error} Last successful results may be outdated.</p>
      ) : (
        <span className="muted small">
          {updatedAt ? 'Updated ' + updatedAt.toLocaleTimeString() + '. Refreshes every 5 seconds.' : 'Loading current records…'}
        </span>
      )}
    </div>
  );
}

/** Sends a correction with an idempotency key, so a retried request can never apply twice. */
export function useCorrections() {
  const last = useRef<{key: string; id: string} | null>(null);
  return async (path: string, payload: Record<string, unknown>) => {
    const key = path + JSON.stringify(payload);
    if (last.current?.key !== key) last.current = {key, id: crypto.randomUUID()};
    const result = await api.post(path, {...payload, requestId: last.current!.id});
    last.current = null;
    return result;
  };
}

export function ChangeHistory({changes}: {changes: Change[]}) {
  return changes.length === 0 ? (
    <p className="muted">No corrections recorded.</p>
  ) : (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
      <table>
        <thead>
          <tr>
            <th>Action</th>
            <th>Category</th>
            <th>Change</th>
            <th>Reason</th>
            <th>Recorded at</th>
            <th>Officer</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => (
            <tr key={c.id}>
              <td>{c.action.toLowerCase().replaceAll('_', ' ')}</td>
              <td>{c.category}</td>
              <td>
                {c.delta > 0 ? '+' : ''}
                {c.delta}
              </td>
              <td className="reason-cell">{c.reason}</td>
              <td>{time(c.created_at)}</td>
              <td>{c.officer_name ?? 'Officer'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const paces = (m: MemberRow) => [m.service_pace, m.brotherhood_pace, m.leadership_pace];

/** Small pace label under an officer table total; only shown when someone needs attention. */
export function PaceFlag({status}: {status?: PaceStatus}) {
  if (status !== 'AT_RISK' && status !== 'BEHIND') return null;
  return <div className={'pace-flag ' + (status === 'AT_RISK' ? 'danger' : 'warning')}>{paceLabel(status)}</div>;
}
