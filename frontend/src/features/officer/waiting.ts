import {useSession} from '@/app/session';
import {useRequestQueues} from '@/features/officer/requests';

/** How many decisions are waiting for this officer: only the areas they decide, plus GD requests they review. 0 for members. */
export function useOfficerWaiting(semester: string | null, officer: boolean): number {
  const {perms} = useSession();
  return useRequestQueues(semester, perms, officer).counts.all;
}
