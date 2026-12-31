import {ErrorMessage} from '@/components/ErrorMessage';
import {PageHeader, SkeletonRows, TabLinks} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {groupPaths, type GroupHome} from '@/features/group/api';
import {ActivityFeed} from '@/features/group/ActivityFeed';
import {ChallengeBoard} from '@/features/group/Challenges';
import {Goals} from '@/features/group/Goals';
import {ChallengeHistory} from '@/features/group/History';
import {JoinGroup} from '@/features/group/JoinGroup';
import {TeammateStrip} from '@/features/group/TeammateStrip';
import {mondayOf, todayCentral} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {useGroupUnread} from '@/features/group/unread';

export type GroupView = 'goals' | 'activity' | 'challenges';

/**
 * The Group tab. Three views, each with its own address:
 * Goals (this week's goals, with boxes to tick), Activity (what the group has been doing, with cheers),
 * and Challenges (the weekly group challenge). Goals are private to the group and never affect points.
 */
export function GroupPage({semester, view, manager}: {semester: string; view: GroupView; manager: boolean}) {
  const live = useLiveQuery<GroupHome>(groupPaths.home(semester), CALM);
  const unread = useGroupUnread().count;
  const data = live.data && typeof live.data.assigned === 'boolean' ? live.data : null;
  const feed = Array.isArray(data?.feed) ? data!.feed! : [];

  return (
    <>
      <PageHeader
        title="My Group"
        description="Set goals for the week, tick them off and cheer each other on. Only your group sees this, and it never changes your points."
        actions={
          manager && (
            <Button variant="secondary" asChild>
              <Link to="/group/portal">Leadership Portal</Link>
            </Button>
          )
        }
      />
      {data?.assigned && data.group && (
        <h2 className="group-name">
          {data.group.name}
          <span className="muted small"> · {data.members?.length ?? 0} {data.members?.length === 1 ? 'member' : 'members'}</span>
        </h2>
      )}
      {data?.assigned && data.members && (
        <TeammateStrip semester={semester} members={data.members} memberId={data.memberId} onChange={live.refresh} />
      )}
      <TabLinks
        label="Group sections"
        tabs={[
          {to: '/group', label: 'Goals', active: view === 'goals'},
          {to: '/group/activity', label: 'Activity', active: view === 'activity', count: view === 'activity' ? 0 : unread},
          {to: '/group/challenges', label: 'Challenges', active: view === 'challenges'},
        ]}
      />
      {live.error && <ErrorMessage message={live.error} />}

      {view === 'challenges' ? (
        <>
          <ChallengeBoard semester={semester} memberId={data?.memberId} manager={manager} />
          <ChallengeHistory semester={semester} />
        </>
      ) : !data ? (
        !live.error && <SkeletonRows count={3} label="Loading your group" />
      ) : !data.assigned ? (
        <JoinGroup semester={semester} placement={data.placement} refresh={live.refresh} />
      ) : view === 'activity' ? (
        <ActivityFeed semester={semester} feed={feed} memberId={data.memberId} optimistic={live.optimistic} refresh={live.refresh} />
      ) : (
        <Goals
          semester={semester}
          home={{goals: Array.isArray(data.goals) ? data.goals : [], weekOf: data.weekOf ?? mondayOf(todayCentral()), today: data.today ?? todayCentral(), copyable: data.copyable ?? 0}}
          refresh={live.refresh}
        />
      )}
    </>
  );
}
