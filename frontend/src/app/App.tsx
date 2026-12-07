import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CalendarDays,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  Contact,
  LogOut,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {AccountAvatarLink, AccountLink, useAccount} from '@/app/Account';
import {InstallHint} from '@/app/InstallHint';
import {OfflineBanner} from '@/app/OfflineBanner';
import {SessionContext, useSession, type Member, type Semester, type Session, permissionChecks} from '@/app/session';
import {TabBar, type Tab} from '@/app/TabBar';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';
import {Join} from '@/features/auth/Join';
import {SignIn} from '@/features/auth/SignIn';
import {CheckIn} from '@/features/events/CheckIn';
import {EventDetail} from '@/features/events/EventDetail';
import {EventsPage, eventsHome} from '@/features/events/EventsPage';
import {Leadership} from '@/features/group/Leadership';
import {MyMonthPage} from '@/features/group/MyMonth';
import {GroupUnreadProvider, unreadLabel, useGroupUnread} from '@/features/group/unread';
import {useOfficerWaiting} from '@/features/officer/waiting';
import {useScrollFade} from '@/app/useScrollFade';
import {MorePage} from '@/features/me/MorePage';
import {CommunityPage} from '@/features/community/CommunityPage';
import {ReimbursementsPage} from '@/features/finance/ReimbursementsPage';
import {NotificationBell, NotificationCenter} from '@/features/notifications';
import {PageHeader, SkeletonRows} from '@/components/kit';
import {MePage} from '@/features/me/MePage';
import {WorkspacePage} from '@/features/me/Workspace';
import {MembersPage} from '@/features/me/Profile';
import {ProgressPage} from '@/features/progress/ProgressPage';
import {api, ApiError} from '@/lib/api';
import {isWithin, Link, matchPath, navigate, usePath} from '@/lib/router';

// Officer-only screens load on demand, so members' phones never download them.
const OfficerPortal = lazy(() => import('@/features/officer/OfficerPortal').then((m) => ({default: m.OfficerPortal})));
const SemesterCreator = lazy(() => import('@/features/officer/SemesterTab').then((m) => ({default: m.SemesterCreator})));
// The privacy notice is rarely opened, so it isn't part of the first download either.
const PrivacyPage = lazy(() => import('@/features/privacy/PrivacyPage').then((m) => ({default: m.PrivacyPage})));

const SEMESTER_KEY = 'semester';

function rememberedSemester(): string {
  try {
    return sessionStorage.getItem(SEMESTER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function App() {
  const path = usePath();
  // The privacy notice is public and static: it shows before (and without) asking the server who you are.
  if (path === '/privacy')
    return (
      <Suspense
        fallback={
          <div className="legal">
            <p role="status" className="sr-only">
              Opening the privacy notice…
            </p>
          </div>
        }
      >
        <PrivacyPage />
      </Suspense>
    );
  const join = matchPath('/join/:token', path);
  return join ? <Join token={join.token} /> : <MemberApp path={path} />;
}

/**
 * What shows while the app finds out who you are (mobile-ux-plan item 12): the outline of the app, never a blank
 * screen. On the free host the server sleeps after a quiet stretch, so after a few seconds it says why it's slow.
 */
function Starting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="starting">
      <div className="starting-outline" aria-hidden="true">
        <i className="s1" />
        <i className="s2" />
        <i className="s3" />
        <i className="s4" />
      </div>
      <p role="status" className={slow ? 'starting-note' : 'sr-only'}>
        {slow ? (
          <>
            <strong>Waking up the server.</strong> After a quiet stretch this can take up to a minute. You don't need to
            refresh.
          </>
        ) : (
          'Loading your membership…'
        )}
      </p>
    </main>
  );
}

/** Loads who is signed in, then shows either the sign-in page or the app shell. */
function MemberApp({path}: {path: string}) {
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semester, setSemesterState] = useState('');

  useEffect(() => {
    let live = true;
    api
      .get<Member>('/api/me')
      .then(async (m) => [m, m.alumnus ? [] : await api.get<Semester[]>('/api/semesters')] as const)
      .then(([m, list]) => {
        if (!live) return;
        const remembered = rememberedSemester();
        setMember(m);
        setSemesters(list);
        setSemesterState(list.some((s) => s.id === remembered) ? remembered : (list[0]?.id ?? ''));
      })
      .catch((e) => {
        if (live && !(e instanceof ApiError && e.status === 401)) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const setSemester = useCallback((id: string) => {
    setSemesterState(id);
    try {
      sessionStorage.setItem(SEMESTER_KEY, id);
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
  }, []);

  const reloadSemesters = useCallback(async () => {
    const list = await api.get<Semester[]>('/api/semesters');
    setSemesters(list);
    setSemesterState((current) => (list.some((s) => s.id === current) ? current : (list[0]?.id ?? '')));
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/logout', {});
      window.location.assign('/');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const session = useMemo<Session | null>(
    () =>
      member && {
        member,
        isOfficer: member.role === 'officer',
        canAdmin: member.role === 'officer' && member.canAdmin !== false,
        perms: permissionChecks(member),
        semesters,
        semester,
        semesterName: semesters.find((s) => s.id === semester)?.name,
        semesterClosed: !!semesters.find((s) => s.id === semester)?.closed,
        setSemester,
        reloadSemesters,
        signOut,
      },
    [member, semesters, semester, setSemester, reloadSemesters, signOut],
  );

  if (loading) return <Starting />;
  if (!session) return <SignIn error={error} next={path} />;
  return (
    <SessionContext.Provider value={session}>
      <GroupUnreadProvider semester={session.semester || null} enabled={!session.member.alumnus}>
        <Shell path={path} error={error} />
      </GroupUnreadProvider>
    </SessionContext.Provider>
  );
}

type NavItem = {to: string; label: string; Icon: LucideIcon};

const MEMBER_NAV: NavItem[] = [
  {to: '/progress', label: 'My progress', Icon: ShieldCheck},
  {to: '/events', label: 'Events', Icon: CalendarDays},
  {to: '/group', label: 'My Group', Icon: Users},
  {to: '/members', label: 'People', Icon: Contact},
  {to: '/more', label: 'More', Icon: Menu},
];

const SIDEBAR_KEY = 'sidebar-closed';
function rememberedSidebar(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

/** Sidebar (desktop), header, the current screen, and the phone tab bar. */
function Shell({path, error}: {path: string; error: string}) {
  const {member, isOfficer, semesters, semester, semesterName, semesterClosed, setSemester, signOut} = useSession();
  const alumnus = !!member.alumnus;
  const account = useAccount();
  // New group posts since you last opened Activity. Not shown while you're reading them.
  const unreadPosts = useGroupUnread().count;
  const groupUnread = isWithin('/group/activity', path) ? 0 : unreadPosts;
  // Desktop only: the sidebar can be closed for more room. Remembered on this device; focus follows the toggle.
  const [sidebarClosed, setSidebarClosed] = useState(rememberedSidebar);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);
  const toggleSidebar = (closed: boolean) => {
    toggled.current = true;
    setSidebarClosed(closed);
    try {
      localStorage.setItem(SIDEBAR_KEY, closed ? '1' : '0');
    } catch {
      /* private mode: lasts for this visit */
    }
  };
  useEffect(() => {
    if (!toggled.current) return;
    (sidebarClosed ? openButton : closeButton).current?.focus();
  }, [sidebarClosed]);

  // "/" is the Progress page; give it its real address without adding a history entry.
  useEffect(() => {
    if (path === '/') navigate(alumnus ? '/members' : '/progress', {replace: true, keepScroll: true});
  }, [path, alumnus]);

  // Phone tab bar (spec decision 23): the same five for members and officers. Officer Portal is first in More,
  // and More carries the officer's waiting count. Me opens from your photo in the top bar.
  const waiting = useOfficerWaiting(semester || null, isOfficer);
  useScrollFade();
  const tabs: Tab[] = [
    {to: '/progress', label: 'Progress', name: 'My progress', Icon: ShieldCheck, active: path === '/' || isWithin('/progress', path)},
    {to: eventsHome(), label: 'Events', name: 'Events', Icon: CalendarDays, active: isWithin('/events', path)},
    {to: '/group', label: 'Group', name: 'My Group', Icon: Users, active: isWithin('/group', path), dot: groupUnread},
    {to: '/members', label: 'People', name: 'People', Icon: Contact, active: isWithin('/members', path)},
    {to: '/more', label: 'More', name: 'More', Icon: Menu, active: isWithin('/more', path) || isWithin('/officer', path) || isWithin('/notifications', path), badge: waiting},
  ];
  const alumniTabs: Tab[] = [
    {to: '/members', label: 'People', name: 'People', Icon: Contact, active: isWithin('/members', path)},
    {to: '/me', label: 'Me', name: 'Me', Icon: UserRound, active: isWithin('/me', path)},
  ];
  const current = (to: string) => (to === '/progress' && path === '/') || isWithin(to, path);

  return (
    <div className={'app-shell' + (sidebarClosed ? ' sidebar-closed' : '')}>
      <aside className="sidebar">
        <AccountAvatarLink account={account} className="phone-only" />
        <button ref={closeButton} type="button" className="sidebar-toggle desktop-only" aria-label="Close sidebar" onClick={() => toggleSidebar(true)}>
          <PanelLeftClose size={20} aria-hidden="true" />
        </button>
        <Link className="brand" to="/progress">
          <img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt="" />
          <span>
            One Army
            <br />
            <strong>Points</strong>
          </span>
        </Link>
        <nav aria-label="Main navigation">
          {(alumnus ? MEMBER_NAV.filter((n) => n.to === '/members') : MEMBER_NAV).map(({to, label, Icon}) => (
            <Link
              key={to}
              to={to === '/events' ? eventsHome() : to}
              className={current(to) ? 'nav-link active' : 'nav-link'}
              aria-current={current(to) ? 'page' : undefined}
              aria-label={to === '/group' && groupUnread > 0 ? `${label}, ${unreadLabel(groupUnread)}` : undefined}
            >
              <Icon size={19} aria-hidden="true" />
              {label}
              {to === '/group' && groupUnread > 0 && <span className="nav-dot" aria-hidden="true" />}
            </Link>
          ))}
        </nav>
        {isOfficer && (
          <nav className="officer-navigation" aria-label="Officer navigation">
            <Link
              to="/officer"
              className={current('/officer') ? 'nav-link active' : 'nav-link'}
              aria-current={current('/officer') ? 'page' : undefined}
            >
              <UserCog size={19} aria-hidden="true" />
              Officer Portal
            </Link>
          </nav>
        )}
        <div className="sidebar-footer">
          <AccountLink account={account} />
          <Button variant="ghost" onClick={() => void signOut()}>
            <LogOut size={17} />
            Sign out
          </Button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          {sidebarClosed && (
            <div className="topbar-start desktop-only">
              <button ref={openButton} type="button" className="sidebar-toggle" aria-label="Open navigation" onClick={() => toggleSidebar(false)}>
                <PanelLeftOpen size={20} aria-hidden="true" />
              </button>
              <AccountAvatarLink account={account} />
            </div>
          )}
          <label className="semester-label">
            <span className="semester-word">Semester</span>
            <select value={semester} onChange={(e) => setSemester(e.target.value)}>
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.closed ? ' (closed)' : ''}
                </option>
              ))}
            </select>
          </label>
          <ThemeToggle />
          {semester && <NotificationBell key={semester} semester={semester} />}
        </header>
        <OfflineBanner />
        {semesterClosed && (
          <p className="notice closed-banner" role="status">
            <Lock size={16} aria-hidden="true" /> {semesterName} is closed. Its records are read-only.
            {isOfficer ? ' Reopen it from Officer Portal → Semester to make corrections.' : ''}
          </p>
        )}
        {error && <ErrorMessage message={error} />}
        {(path === '/' || path === '/progress') && <InstallHint />}
        <Screen path={path} />
        <footer className="page-footer">Times shown in Central Time. Attendance credit is confirmed by the server.</footer>
      </main>
      <TabBar tabs={alumnus ? alumniTabs : tabs} />
    </div>
  );
}

/** My attendance moved onto Progress (Phase 1); old links still land on it. */
function ToMyRecord() {
  useEffect(() => {
    navigate('/progress#my-record', {replace: true});
  }, []);
  return null;
}

/** Picks the screen for the current URL. */
function Screen({path}: {path: string}) {
  const {member, isOfficer, semester} = useSession();
  const checkIn = matchPath('/check-in/:token', path);
  if (checkIn) return <CheckIn token={checkIn.token} />;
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
