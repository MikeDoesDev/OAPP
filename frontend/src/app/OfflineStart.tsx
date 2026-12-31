import {useEffect, useState} from 'react';
import {ThemeToggle} from '@/app/ThemeToggle';
import {Button} from '@/components/ui/button';
import {recall} from '@/features/auth/remembered';
import * as checkInQueue from '@/features/events/checkInQueue';
import {OfflineCheckIn} from '@/features/events/OfflineCheckIn';
import {matchPath} from '@/lib/router';

const RETRY_MS = 20_000;

/** Asks the server again when signal returns, when the app comes back to the front, and every 20 seconds. */
function useRetryWhenBack(retry: () => Promise<void>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const again = () => void retry();
    const visible = () => {
      if (document.visibilityState === 'visible') again();
    };
    const timer = window.setInterval(again, RETRY_MS);
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [retry, active]);
}

/**
 * The app opened with no network, so the server can't say who is signed in (T48). A check-in link can still be saved
 * for the member this phone remembers; everything else waits, and opens by itself once the server answers.
 */
export function OfflineStart({path, retry}: {path: string; retry: () => Promise<void>}) {
  const checkIn = matchPath('/check-in/:token', path);
  const member = checkIn ? recall() : null;
  // After "Not you?" the app doesn't open by itself: it would open as the remembered member.
  const [notYou, setNotYou] = useState(false);
  useRetryWhenBack(retry, !notYou);
  return (
    <main className="entry">
      <ThemeToggle />
      {checkIn && member ? (
        <OfflineCheckIn
          key={checkIn.token}
          token={checkIn.token}
          code={new URLSearchParams(window.location.search).get('c')}
          member={member}
          notYou={notYou}
          setNotYou={setNotYou}
        />
      ) : (
        <Offline checkIn={!!checkIn} retry={retry} />
      )}
    </main>
  );
}

function Offline({checkIn, retry}: {checkIn: boolean; retry: () => Promise<void>}) {
  const [checking, setChecking] = useState(false);
  const [tried, setTried] = useState(false);
  const [savedCheckIn] = useState(() => checkInQueue.read().some((e) => !e.problem));

  async function tryAgain() {
    setChecking(true);
    await retry(); // when the server answers, the app replaces this screen
    setChecking(false);
    setTried(true);
  }

  return (
    <div className="entry-card">
      <img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt="One Army" />
      <h1>You're offline</h1>
      {checkIn ? (
        <p>
          You are not checked in. This phone doesn't know who you are yet, so the check-in can't be saved. Keep this page
          open until you have signal, or scan the code again then.
        </p>
      ) : (
        <p>One Army Points needs a connection to open. It opens by itself once you have signal.</p>
      )}
      {savedCheckIn && (
        <p className="notice" role="status">
          A check-in is saved on this phone, and you are not checked in yet. Open the app when you have signal to send it.
        </p>
      )}
      <Button disabled={checking} onClick={() => void tryAgain()}>
        {checking ? 'Checking…' : 'Try again'}
      </Button>
      <p role="status" className="small">
        {tried && !checking && 'Still offline. Check your signal.'}
      </p>
    </div>
  );
}
