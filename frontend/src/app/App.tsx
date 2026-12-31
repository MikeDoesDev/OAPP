import {Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {launchReady} from '@/app/launch';
import {OfflineStart} from '@/app/OfflineStart';
import {onDemand} from '@/app/onDemand';
import {SessionContext, type Member, type Semester, type Session, permissionChecks} from '@/app/session';
import {Shell} from '@/app/Shell';
import {ScreenSkeleton} from '@/components/kit';
import {Join} from '@/features/auth/Join';
import {forget, remember} from '@/features/auth/remembered';
import {SignIn} from '@/features/auth/SignIn';
import {GroupUnreadProvider} from '@/features/group/unread';
import {api, ApiError, isOffline, onSignedOut} from '@/lib/api';
import {matchPath, usePath} from '@/lib/router';
import {liveQueriesSettled} from '@/lib/useLiveQuery';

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
  const join = matchPath('/join/:token', path);
  // The privacy notice and an invitation don't wait for the server to say who you are, and neither does the launch screen.
  const standalone = path === '/privacy' || !!join;
  useEffect(() => {
    if (standalone) launchReady();
  }, [standalone]);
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
  return join ? <Join token={join.token} /> : <MemberApp path={path} />;
}

/** Loads who is signed in, then shows the app shell, the sign-in page or, with no network, the offline screen. */
function MemberApp({path}: {path: string}) {
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semester, setSemesterState] = useState('');

  // One question at a time: a retry joins the one already on its way, which can take a minute on a waking server.
  const asking = useRef<Promise<void> | null>(null);
  const load = useCallback(() => {
    const ask = async () => {
      try {
        const m = await api.get<Member>('/api/me');
        remember(m);
        const list = m.alumnus ? [] : await api.get<Semester[]>('/api/semesters');
        const remembered = rememberedSemester();
        setMember(m);
        setSemesters(list);
        setSemesterState(list.some((s) => s.id === remembered) ? remembered : (list[0]?.id ?? ''));
        setOffline(false);
        setError('');
      } catch (e) {
        const status = e instanceof ApiError ? e.status : null;
        if (status === 403) forget(); // no longer an active member
        setOffline(isOffline(e));
        setError(status === 401 || isOffline(e) ? '' : (e as Error).message);
      } finally {
        setLoading(false);
        asking.current = null;
      }
    };
    return (asking.current ??= ask());
  }, []);

  useEffect(() => onSignedOut(forget), []);
  useEffect(() => void load(), [load]);

  // The launch screen (index.html) stays until the session check has answered and the first screen's data has loaded
  // or failed. This effect runs after the first screen's own, so its queries are on their way by now.
  useEffect(() => {
    if (!loading) void liveQueriesSettled().then(launchReady);
  }, [loading]);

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
      forget();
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

  if (loading) return null;
  if (!session && offline) return <OfflineStart path={path} retry={load} />;
  // A check-in keeps its rotating QR code (?c=) through sign-in; other screens come back without their query.
  if (!session) return <SignIn error={error} next={matchPath('/check-in/:token', path) ? path + window.location.search : path} />;
  // The rotating QR display fills the whole screen, without the app's navigation.
  const display = session.isOfficer && matchPath('/officer/events/:id/display', path);
  if (display)
    return (
      <Suspense fallback={<ScreenSkeleton label="Opening the check-in display" />}>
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
