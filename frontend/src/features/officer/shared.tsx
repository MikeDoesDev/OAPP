import {useRef} from 'react';
import type {EventRow, MemberRow} from '@/features/officer/types';
import {paceLabel, type PaceStatus} from '@/features/progress/Pace';
import {api} from '@/lib/api';
import {CALM, LIVE, type Tier} from '@/lib/useLiveQuery';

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

/**
 * How often an officer view of these events refreshes: LIVE while a check-in window is open, otherwise CALM. LIVE
 * starts one CALM interval before a window opens, so the last calm refresh before it switches the view in time; while
 * LIVE, the next refresh after the window closes slows it down again.
 */
export function checkInTier(events: Array<Pick<EventRow, 'kind' | 'closed' | 'opens_at' | 'closes_at'>>, now = Date.now()): Tier {
  const live = events.some(
    (e) => e.kind !== 'CALENDAR' && !e.closed && new Date(e.opens_at).getTime() - CALM <= now && now < new Date(e.closes_at).getTime(),
  );
  return live ? LIVE : CALM;
}

/** "every 5 seconds", "every 2 minutes" */
const refreshText = (ms: number) => (ms < 60_000 ? `every ${ms / 1000} seconds` : `every ${ms / 60_000} minutes`);

/** "Updated 2:06 PM" line for live officer views, or a warning when refreshes are failing. */
export function LiveStatus({error, updatedAt, every}: {error: string; updatedAt: Date | null; every: Tier}) {
  return (
    <div className="live-status" role="status">
      {error ? (
        <p className="notice error">Updates paused or delayed: {error} Last successful results may be outdated.</p>
      ) : (
        <span className="muted small">
          {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}. Refreshes ${refreshText(every)}.` : 'Loading current records…'}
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

export const paces = (m: MemberRow) => [m.service_pace, m.brotherhood_pace, m.leadership_pace];

/** Small pace label under an officer table total; only shown when someone needs attention. */
export function PaceFlag({status}: {status?: PaceStatus}) {
  if (status !== 'AT_RISK' && status !== 'BEHIND') return null;
  return <div className={'pace-flag ' + (status === 'AT_RISK' ? 'danger' : 'warning')}>{paceLabel(status)}</div>;
}
