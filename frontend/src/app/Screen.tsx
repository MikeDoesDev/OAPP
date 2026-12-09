import {Suspense, useEffect} from 'react';
import {onDemand} from '@/app/onDemand';
import {PullToRefresh} from '@/app/PullToRefresh';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import {CheckIn} from '@/features/events/CheckIn';
import {NotificationCenter} from '@/features/notifications';
import {PageHeader, SkeletonRows} from '@/components/kit';
import {ProgressPage} from '@/features/progress/ProgressPage';
import {eventPaths} from '@/features/events/api';
import {groupPaths} from '@/features/group/api';
import {progressPaths} from '@/features/progress/api';
import {isWithin, Link, matchPath, navigate} from '@/lib/router';
import {prefetchQuery} from '@/lib/useLiveQuery';

// The first download holds only what opening the app needs: the shell, My progress and check-in. Every other screen
// downloads the first time it opens (Shell shows a skeleton meanwhile), so members never download officer screens.
const EventsPage = onDemand(() => import('@/features/events/EventsPage'), (m) => m.EventsPage);
const EventDetail = onDemand(() => import('@/features/events/EventDetail'), (m) => m.EventDetail);
const Leadership = onDemand(() => import('@/features/group/Leadership'), (m) => m.Leadership);
const MyMonthPage = onDemand(() => import('@/features/group/MyMonth'), (m) => m.MyMonthPage);
const MembersPage = onDemand(() => import('@/features/me/MembersPage'), (m) => m.MembersPage);
const MePage = onDemand(() => import('@/features/me/MePage'), (m) => m.MePage);
const WorkspacePage = onDemand(() => import('@/features/me/Workspace'), (m) => m.WorkspacePage);
const MorePage = onDemand(() => import('@/features/me/MorePage'), (m) => m.MorePage);
const CommunityPage = onDemand(() => import('@/features/community/CommunityPage'), (m) => m.CommunityPage);
const ReimbursementsPage = onDemand(() => import('@/features/finance/ReimbursementsPage'), (m) => m.ReimbursementsPage);
const OfficerPortal = onDemand(() => import('@/features/officer/OfficerPortal'), (m) => m.OfficerPortal);
const RecapPage = onDemand(() => import('@/features/recap/RecapPage'), (m) => m.RecapPage);
const SemesterCreator = onDemand(() => import('@/features/officer/SemesterTab'), (m) => m.SemesterCreator);

/**
 * The tabs' screens and the first data each one asks for, fetched ahead while the app is idle (Shell, T24a), so a tab
 * tap draws content at once. Loads each once; the screen keeps it fresh at its own tier when it opens.
 */
export function prefetchTabs(semester: string) {
  [EventsPage, Leadership, MembersPage, MorePage].forEach((screen) => screen.preload());
  [
    progressPaths.mine(semester),
    progressPaths.requirements(semester),
    eventPaths.list(semester),
    eventPaths.absences(semester),
    '/api/leadership/' + semester + '/access',
    groupPaths.home(semester),
    '/api/members',
  ].forEach((path) => void prefetchQuery(path));
}

/** My attendance moved onto Progress (Phase 1); old links still land on it. */
function ToMyRecord() {
  useEffect(() => {
    navigate('/progress#my-record', {replace: true});
  }, []);
  return null;
}

/** Picks the screen for the current URL. */
export function Screen({path}: {path: string}) {
  const {member, isOfficer, semester} = useSession();
  const checkIn = matchPath('/check-in/:token', path);
  if (checkIn) return <CheckIn token={checkIn.token} code={new URLSearchParams(window.location.search).get('c')} />;
  if (member.alumnus && !isWithin('/members', path) && !isWithin('/me', path)) return <AlumniOnly />;
  if (path === '/me/responsibilities') return <WorkspacePage />;
  if (isWithin('/me', path)) return <MePage />;
  if (path === '/more') return <MorePage />;
  if (path === '/more/reimbursements') return <ReimbursementsPage />;
  if (['/more/bulletin', '/more/polls', '/more/docs'].includes(path)) return <CommunityPage path={path}/>;
  if (path === '/notifications') return <><PageHeader title="Your updates" back={{to: '/more', label: 'More'}} />{semester ? <NotificationCenter key={semester} semester={semester}/> : <p>Select a semester to view updates.</p>}</>;
  if (isWithin('/members', path)) return <MembersPage selected={matchPath('/members/:id', path)?.id ?? null} />;

  const needsSemester = ['/', '/progress', '/recap', '/events', '/attendance', '/group', '/officer'].some((base) => base === path || isWithin(base, path));
  // A brand-new server has no semester yet. Officers set one up right here; otherwise they could never reach the
  // Officer Portal's Semester page, which itself needs a semester.
  if (needsSemester && !semester && isOfficer)
    return (
      <>
        <PageHeader title="Set up your first semester" description="Points, events and requests all belong to a semester. Create the current one to get started; you can correct its dates later." />
        <Suspense fallback={<SkeletonRows count={2} label="Loading semester setup" />}>
          <SemesterCreator />
        </Suspense>
      </>
    );
  if (needsSemester && !semester)
    return (
      <section className="panel">
        <h1>No semester configured</h1>
        <p>An officer needs to set up the current semester before attendance can be tracked.</p>
      </section>
    );

  // Progress, Events and Group load again with a pull from the top (T24a).
  if (path === '/' || path === '/progress')
    return (
      <PullToRefresh>
        <ProgressPage semester={semester} name={member.displayName} />
      </PullToRefresh>
    );
  if (path === '/recap') return <RecapPage />;
  if (path === '/events' || path === '/events/calendar')
    return (
      <PullToRefresh>
        <EventsPage semester={semester} view={path === '/events' ? 'list' : 'calendar'} />
      </PullToRefresh>
    );
  const eventId = matchPath('/events/:id', path)?.id;
  if (eventId) return <EventDetail semester={semester} id={eventId} />;
  if (path === '/attendance') return <ToMyRecord />;
  if (path === '/group/month') return <MyMonthPage />;
  if (isWithin('/group', path))
    return (
      <PullToRefresh>
        <Leadership key={semester} semester={semester} path={path} />
      </PullToRefresh>
    );
  if (isWithin('/officer', path) && isOfficer) return <OfficerPortal key={semester} semester={semester} path={path} />;
  return <NotFound />;
}

function NotFound() {
  return (
    <section className="panel">
      <h1>Page not found</h1>
      <p className="muted">That screen doesn't exist, or you don't have access to it.</p>
      <Button asChild>
        <Link to="/progress">Go to my progress</Link>
      </Button>
    </section>
  );
}

/** What alumni see on a screen that's for current members (D6d). The server refuses these anyway. */
function AlumniOnly() {
  return (
    <>
      <PageHeader title="For current members" />
      <section className="panel">
        <p>As an alumnus you can find people in the directory and on the alumni map, and keep your own profile up to date.</p>
        <p>
          <Link to="/members">Go to People</Link> · <Link to="/me">Your profile</Link>
        </p>
      </section>
    </>
  );
}
