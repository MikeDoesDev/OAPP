import {useSession} from '@/app/session';
import {officerPaths} from '@/features/officer/api';
import {visibleAreas} from '@/features/officer/requests';
import {ACTIVE, useLiveQuery} from '@/lib/useLiveQuery';

/** GET /api/officer/waiting: decisions waiting in the queues and areas this officer decides (the server leaves out the rest). */
export type WaitingCounts = {pointRequests?: number; absences?: number; gd?: number; reimbursements?: number; reportedPosts?: number; total: number};

/**
 * How many decisions are waiting for this officer, from one small request shared by the badge on More, the More page
 * and the Officer Portal. 0 for members and for officers who decide nothing. `refresh` after a decision.
 */
export function useOfficerWaiting(semester: string | null, officer: boolean) {
  const {perms} = useSession();
  const on = officer && !!semester && visibleAreas(perms).length > 0;
  const live = useLiveQuery<WaitingCounts>(on ? officerPaths.waiting(semester!) : null, ACTIVE);
  return {count: live.data?.total ?? 0, refresh: live.refresh};
}
