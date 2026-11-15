import {useEffect, useState} from 'react';
import {
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Contact,
  LogOut,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {InstallHint} from '@/app/InstallHint';
import {TabBar, type Tab} from '@/app/TabBar';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';
import {Join} from '@/features/auth/Join';
import {CheckIn} from '@/features/events/CheckIn';
import {EventsPage} from '@/features/events/EventsPage';
import {HistoryPage} from '@/features/events/HistoryPage';
import {Leadership} from '@/features/group/Leadership';
import {MePage} from '@/features/me/MePage';
import {MembersPage} from '@/features/me/Profile';
import {OfficerPortal} from '@/features/officer/OfficerPortal';
import {ProgressPage} from '@/features/progress/ProgressPage';
import {api, ApiError} from '@/lib/api';

type Member = {id: string; displayName: string; role: 'member' | 'officer'};
type Semester = {id: string; name: string};

type Page = 'progress' | 'events' | 'history' | 'officer' | 'group' | 'members' | 'me';

export function App() {
  const joinToken = location.pathname.startsWith('/join/') ? location.pathname.split('/')[2] : null;
  return joinToken ? <Join token={joinToken} /> : <MemberApp />;
}
function MemberApp() {
  const [member, setMember] = useState<Member | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [semesters, setSemesters] = useState<Semester[]>([]),
    [semester, setSemester] = useState(''),
    [page, setPage] = useState<Page>('progress');
  const navigation: Array<[Page, string, LucideIcon]> = [
    ['progress', 'My progress', ShieldCheck],
    ['events', 'Events', CalendarDays],
    ['history', 'My attendance', ClipboardList],
    ['group', 'My Group', Users],
    ['members', 'Members', Contact],
    ['me', 'Me', UserRound],
  ];
  const token = window.location.pathname.startsWith('/check-in/') ? window.location.pathname.split('/')[2] : null;
  useEffect(() => {
    let live = true;
    Promise.all([api.get<Member>('/api/me'), api.get<Semester[]>('/api/semesters')])
      .then(([m, s]) => {
        if (live) {
          setMember(m);
          setSemesters(s);
          setSemester(s[0]?.id ?? '');
        }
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
  const tabs: Tab<Page>[] = [
    {id: 'progress', label: 'Progress', name: 'My progress', Icon: ShieldCheck},
    {id: 'events', label: 'Events', name: 'Events', Icon: CalendarDays},
    {id: 'group', label: 'Group', name: 'My Group', Icon: Users},
    ...(member?.role === 'officer' ? [{id: 'officer' as Page, label: 'Officer', name: 'Officer Portal', Icon: UserCog}] : []),
    {id: 'me', label: 'Me', name: 'Me', Icon: UserRound},
  ];
  async function logout() {
    try {
      await api.post('/logout', {});
      window.location.assign('/');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (loading)
    return (
      <main className="entry">
        <p role="status">Loading your membership…</p>
      </main>
    );
  if (!member)
    return (
      <main className="entry">
        <ThemeToggle />
        <div className="entry-card">
          <img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt="One Army" />
          <p className="eyebrow">One Army · Texas Aggie Men United</p>
          <h1>
            Your attendance.
            <br />
            Your progress.
          </h1>
          <p>One place to check in, track your points, and see what’s left this semester.</p>
          {error && <ErrorMessage message={error} />}
          <Button asChild>
            <a href={'/sign-in' + (token ? '?next=' + encodeURIComponent('/check-in/' + token) : '')}>
              Continue with Google <ChevronRight size={18} />
            </a>
          </Button>
          <p className="muted small">Use the Google account on your organization’s roster.</p>
        </div>
      </main>
    );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt="" />
          <span>
            One Army
            <br />
            <strong>Points</strong>
          </span>
        </a>
        <nav aria-label="Main navigation">
          {navigation.map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id && !token ? 'nav-link active' : 'nav-link'}
              onClick={() => {
                if (token) window.location.assign('/');
                else setPage(id as Page);
              }}
              aria-current={page === id && !token ? 'page' : undefined}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        {member.role === 'officer' && (
          <nav className="officer-navigation" aria-label="Officer navigation">
            <button
              className={page === 'officer' ? 'nav-link active' : 'nav-link'}
              onClick={() => {
                if (token) window.location.assign('/');
                else setPage('officer');
              }}
              aria-current={page === 'officer' ? 'page' : undefined}
            >
              <Users size={19} />
              Officer Portal
            </button>
          </nav>
        )}
        <div className="sidebar-footer">
          <p>
            <strong>{member.displayName}</strong>
            <span className="muted">{member.role === 'officer' ? 'Officer account' : 'Member account'}</span>
          </p>
          <Button variant="ghost" onClick={logout}>
            <LogOut size={17} />
            Sign out
          </Button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <label className="semester-label">
            <span className="semester-word">Semester</span>
            <select value={semester} onChange={(e) => setSemester(e.target.value)}>
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <ThemeToggle />
          <Button className="mobile-signout" variant="ghost" onClick={logout}>
            <LogOut size={17} />
            Sign out
          </Button>
        </header>
        {error && <ErrorMessage message={error} />}
        {!token && page === 'progress' && <InstallHint />}
        {token ? (
          <CheckIn token={token} />
        ) : page === 'me' ? (
          <MePage
            semester={semester || null}
            semesterName={semesters.find((s) => s.id === semester)?.name}
            onSignOut={logout}
            onOpenMembers={() => {
              setPage('members');
              window.scrollTo(0, 0);
            }}
          />
        ) : page === 'members' ? (
          <MembersPage />
        ) : !semester ? (
          <section className="panel">
            <h1>No semester configured</h1>
            <p>An officer needs to set up the current semester before attendance can be tracked.</p>
          </section>
        ) : page === 'events' ? (
          <EventsPage
            semester={semester}
            openHistory={() => {
              setPage('history');
              window.scrollTo(0, 0);
            }}
          />
        ) : page === 'group' ? (
          <Leadership key={semester} semester={semester} />
        ) : page === 'progress' ? (
          <ProgressPage semester={semester} name={member.displayName} />
        ) : page === 'history' ? (
          <HistoryPage semester={semester} />
        ) : member.role === 'officer' ? (
          <OfficerPortal key={semester} semester={semester} />
        ) : (
          <ProgressPage semester={semester} name={member.displayName} />
        )}
        <footer className="page-footer">Times shown in Central Time. Attendance credit is confirmed by the server.</footer>
      </main>
      <TabBar
        tabs={tabs}
        active={token ? null : page === 'history' ? 'events' : page === 'members' ? 'me' : page}
        onSelect={(id) => {
          if (token) window.location.assign('/');
          else {
            setPage(id);
            window.scrollTo(0, 0);
          }
        }}
      />
    </div>
  );
}
