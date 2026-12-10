import {Suspense, useEffect, useRef, useState} from 'react';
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
import {prefetchTabs, Screen} from '@/app/Screen';
import {whenIdle} from '@/app/prefetch';
import {useSession} from '@/app/session';
import {TabBar, type Tab} from '@/app/TabBar';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {ScreenSkeleton} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {PendingCheckIns, usePendingCheckIns} from '@/features/events/PendingCheckIns';
import {eventsHome} from '@/features/events/views';
import {unreadLabel, useGroupUnread} from '@/features/group/unread';
import {useOfficerWaiting} from '@/features/officer/waiting';
import {useScrollFade} from '@/app/useScrollFade';
import {NotificationBell} from '@/features/notifications';
import {isWithin, Link, navigate} from '@/lib/router';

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
export function Shell({path, error}: {path: string; error: string}) {
  const {member, isOfficer, semesters, semester, semesterName, semesterClosed, setSemester, signOut} = useSession();
  const alumnus = !!member.alumnus;
  const account = useAccount();
  const waitingCheckIns = usePendingCheckIns(member.id).list.filter((e) => !e.problem).length;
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

  // While idle, fetch the other tabs' code and first data, so a tab tap shows content at once (T24a).
  useEffect(() => {
    if (alumnus || !semester) return;
    return whenIdle(() => prefetchTabs(semester));
  }, [alumnus, semester]);

  // Phone tab bar (spec decision 23): the same five for members and officers. Officer Portal is first in More,
  // and More carries the officer's waiting count. Me opens from your photo in the top bar.
  const waiting = useOfficerWaiting(semester || null, isOfficer).count;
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
          <Button variant="quiet" onClick={() => void signOut()}>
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
        <OfflineBanner waiting={waitingCheckIns} />
        <PendingCheckIns path={path} />
        {semesterClosed && (
          <p className="notice closed-banner" role="status">
            <Lock size={16} aria-hidden="true" /> {semesterName} is closed. Its records are read-only.
            {isOfficer ? ' Reopen it from Officer Portal → Semester to make corrections.' : ''}
          </p>
        )}
        {error && <ErrorMessage message={error} />}
        {(path === '/' || path === '/progress') && <InstallHint />}
        {/* The part that moves in a screen transition (lib/router.tsx); the bars around it stay put. */}
        <div className="screen-view">
          <Suspense fallback={<ScreenSkeleton label="Opening this screen" />}>
            <Screen path={path} />
          </Suspense>
        </div>
        <footer className="page-footer">Times shown in Central Time. Attendance credit is confirmed by the server.</footer>
      </main>
      <TabBar tabs={alumnus ? alumniTabs : tabs} />
    </div>
  );
}
