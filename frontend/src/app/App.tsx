import {Suspense, useCallback, useEffect, useMemo, useState} from 'react';
import {onDemand} from '@/app/onDemand';
import {SessionContext, type Member, type Semester, type Session, permissionChecks} from '@/app/session';
import {Shell} from '@/app/Shell';
import {Join} from '@/features/auth/Join';
import {SignIn} from '@/features/auth/SignIn';
import {GroupUnreadProvider} from '@/features/group/unread';
import {api, ApiError} from '@/lib/api';
import {matchPath, usePath} from '@/lib/router';

// The privacy notice is rarely opened, so it isn't part of the first download either.
const PrivacyPage = onDemand(() => import('@/features/privacy/PrivacyPage'), (m) => m.PrivacyPage);
// Officer-only, like the Officer Portal.
const EventDisplay = onDemand(() => import('@/features/officer/EventDisplay'), (m) => m.EventDisplay);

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
  // A check-in keeps its rotating QR code (?c=) through sign-in; other screens come back without their query.
  if (!session) return <SignIn error={error} next={matchPath('/check-in/:token', path) ? path + window.location.search : path} />;
  // The rotating QR display fills the whole screen, without the app's navigation.
  const display = session.isOfficer && matchPath('/officer/events/:id/display', path);
  if (display)
    return (
      <Suspense fallback={<Starting />}>
        <EventDisplay id={display.id} />
      </Suspense>
    );
  return (
    <SessionContext.Provider value={session}>
      <GroupUnreadProvider semester={session.semester || null} enabled={!session.member.alumnus}>
        <Shell path={path} error={error} />
      </GroupUnreadProvider>
    </SessionContext.Provider>
  );
}
