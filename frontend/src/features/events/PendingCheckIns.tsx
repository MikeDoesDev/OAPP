import {useCallback, useEffect, useState} from 'react';
import {CircleAlert} from 'lucide-react';
import {useSession} from '@/app/session';
import {useToast} from '@/components/feedback';
import {checkIn, type CheckInResult} from '@/features/events/api';
import * as queue from '@/features/events/checkInQueue';
import {onConnectivity} from '@/lib/api';
import {Link} from '@/lib/router';

const RETRY_MS = 20_000;

/** The signed-in member's saved check-ins, kept current as they are sent or refused. */
export function usePendingCheckIns(memberId: string) {
  const look = useCallback(() => ({list: queue.mine(queue.read(), memberId), needsSignIn: queue.needsSignIn()}), [memberId]);
  const [state, setState] = useState(look);
  useEffect(() => {
    setState(look());
    return queue.subscribe(() => setState(look()));
  }, [look]);
  return state;
}

// A check-in screen that is open for an event hears its own result; anywhere else the member gets a toast.
const screens = new Map<string, (result: CheckInResult) => void>();

/** Lets the check-in screen for `token` show a saved check-in's acceptance itself. */
export function useAcceptedHere(token: string, show: (result: CheckInResult) => void) {
  useEffect(() => {
    screens.set(token, show);
    return () => {
      if (screens.get(token) === show) screens.delete(token);
    };
  }, [token, show]);
}

/** The toast for a saved check-in the server recorded. */
export function acceptedText(title: string, result: CheckInResult): string {
  const event = title && ` to ${title}`; // '' when it was saved without knowing the event (T48)
  if (result.status === 'ALREADY_RECORDED') return `You’re already checked in${event}.`;
  const n = result.awardedPoints;
  return `You’re checked in${event}.` + (n ? ` ${n} ${n === 1 ? 'point' : 'points'} recorded.` : '');
}

/**
 * Sends saved check-ins (T14): at once, when the connection returns, when the app comes back to the front, and every
 * 20 seconds while any are waiting. Shows one line when a saved check-in needs the member: the server refused it, or
 * they must sign in again to send it. Lives in the app shell, so it works on every screen.
 */
export function PendingCheckIns({path}: {path: string}) {
  const {member} = useSession();
  const toast = useToast();
  const {list, needsSignIn} = usePendingCheckIns(member.id);
  const anyWaiting = list.some((e) => !e.problem);

  useEffect(() => {
    if (!anyWaiting) return;
    const send = () =>
      void queue.sendWaiting(
        member.id,
        (e) => checkIn(e.token, e.password ?? '', e.code ?? null),
        (e, result) => {
          const screen = screens.get(e.token);
          if (screen) screen(result);
          else toast.success(acceptedText(e.title, result));
        },
      );
    const visible = () => {
      if (document.visibilityState === 'visible') send();
    };
    send();
    const timer = window.setInterval(send, RETRY_MS);
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', visible);
    const stop = onConnectivity((reachable) => reachable && send());
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', visible);
      stop();
    };
  }, [anyWaiting, member.id, toast]);

  // The check-in screen explains its own event; this line is for everywhere else.
  const refused = list.find((e) => e.problem && path !== '/check-in/' + e.token);
  if (anyWaiting && needsSignIn)
    return (
      <p className="notice pending-check-in" role="status">
        <CircleAlert size={16} aria-hidden="true" />
        <span>
          Your saved check-in can’t be sent until you sign in again.{' '}
          <a href={'/sign-in?next=' + encodeURIComponent(path)}>Sign in</a>
        </span>
      </p>
    );
  if (!refused) return null;
  return (
    <p className="notice pending-check-in" role="status">
      <CircleAlert size={16} aria-hidden="true" />
      <span>
        Your saved check-in{refused.title && ` to ${refused.title}`} wasn’t recorded. <Link to={'/check-in/' + refused.token}>See what to do</Link>
      </span>
    </p>
  );
}
