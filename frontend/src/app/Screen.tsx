import {lazy, Suspense, useEffect} from 'react';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import {CheckIn} from '@/features/events/CheckIn';
import {EventDetail} from '@/features/events/EventDetail';
import {EventsPage} from '@/features/events/EventsPage';
import {Leadership} from '@/features/group/Leadership';
import {MyMonthPage} from '@/features/group/MyMonth';
import {MorePage} from '@/features/me/MorePage';
import {CommunityPage} from '@/features/community/CommunityPage';
import {ReimbursementsPage} from '@/features/finance/ReimbursementsPage';
import {NotificationCenter} from '@/features/notifications';
import {PageHeader, SkeletonRows} from '@/components/kit';
import {MePage} from '@/features/me/MePage';
import {WorkspacePage} from '@/features/me/Workspace';
import {MembersPage} from '@/features/me/MembersPage';
import {ProgressPage} from '@/features/progress/ProgressPage';
import {isWithin, Link, matchPath, navigate} from '@/lib/router';

// Officer-only screens load on demand, so members' phones never download them.
const OfficerPortal = lazy(() => import('@/features/officer/OfficerPortal').then((m) => ({default: m.OfficerPortal})));
const SemesterCreator = lazy(() => import('@/features/officer/SemesterTab').then((m) => ({default: m.SemesterCreator})));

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

  const needsSemester = ['/', '/progress', '/events', '/attendance', '/group', '/officer'].some((base) => base === path || isWithin(base, path));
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

  if (path === '/' || path === '/progress') return <ProgressPage semester={semester} name={member.displayName} />;
  if (path === '/events' || path === '/events/calendar') return <EventsPage semester={semester} view={path === '/events' ? 'list' : 'calendar'} />;
  const eventId = matchPath('/events/:id', path)?.id;
  if (eventId) return <EventDetail semester={semester} id={eventId} />;
  if (path === '/attendance') return <ToMyRecord />;
  if (path === '/group/month') return <MyMonthPage />;
  if (isWithin('/group', path)) return <Leadership key={semester} semester={semester} path={path} />;
  if (isWithin('/officer', path) && isOfficer)
    return (
      <Suspense fallback={<SkeletonRows count={4} label="Loading the Officer Portal" />}>
        <OfficerPortal key={semester} semester={semester} path={path} />
      </Suspense>
    );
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
