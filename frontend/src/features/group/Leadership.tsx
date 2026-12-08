import {Suspense} from 'react';
import {onDemand} from '@/app/onDemand';
import {ScreenSkeleton} from '@/components/kit';
import {GroupPage, type GroupView} from '@/features/group/GroupPage';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

// Only Leadership Officers open the portal, so members never download it.
const LeadershipPortal = onDemand(() => import('@/features/group/LeadershipPortal'), (m) => m.LeadershipPortal);

/**
 * The Group area. Members get the Group tab (goals, activity, challenges). Leadership Officers also get the
 * Leadership Portal at /group/portal, which manages groups and challenges and never shows anyone's goals.
 */
export function Leadership({semester, path}: {semester: string; path: string}) {
  const permission = useLiveQuery<{manager: boolean}>('/api/leadership/' + semester + '/access', ONCE);
  const manager = !!permission.data?.manager;

  if (path === '/group/portal' && manager)
    return (
      <Suspense fallback={<ScreenSkeleton label="Opening the Leadership Portal" />}>
        <LeadershipPortal semester={semester} />
      </Suspense>
    );

  const view: GroupView = path === '/group/activity' ? 'activity' : path === '/group/challenges' ? 'challenges' : 'goals';
  return <GroupPage semester={semester} view={view} manager={manager} />;
}
