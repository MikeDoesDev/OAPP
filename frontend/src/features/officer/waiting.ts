import {officerPaths} from '@/features/officer/api';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** How many decisions are waiting for this officer (point requests + absences). 0 for members. */
export function useOfficerWaiting(semester: string | null, officer: boolean): number {
  const enabled = officer && !!semester;
  const absences = useLiveQuery<Array<{status: string}>>(enabled ? officerPaths.absences(semester!) : null);
  const requests = useLiveQuery<Array<{status: string}>>(enabled ? officerPaths.pointRequests(semester!) : null);
  const pending = (rows: unknown) => (Array.isArray(rows) ? rows.filter((r) => r?.status === 'PENDING').length : 0);
  return pending(absences.data) + pending(requests.data);
}
