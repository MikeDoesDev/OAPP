import {useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';
import {chooseKeep} from '@/features/auth/remembered';
import * as checkInQueue from '@/features/events/checkInQueue';
import {Link} from '@/lib/router';

/**
 * Signed-out landing page. After Google sign-in the member returns to the screen they asked for.
 * "Keep me signed in on this device" (on by default) keeps the installed app signed in between opens.
 */
export function SignIn({error, next}: {error: string; next: string}) {
  const [keep, setKeep] = useState(true);
  // A check-in saved with no signal (T14) is sent only once its member signs in again.
  const [savedCheckIn] = useState(() => checkInQueue.read().some((e) => !e.problem));
  const changeKeep = (next: boolean) => {
    setKeep(next);
    if (!next) chooseKeep(false); // at once, however the sign-in link is then opened; ticking counts on signing in
  };
  const query = new URLSearchParams();
  if (next && next !== '/') query.set('next', next);
  if (!keep) query.set('keep', '0');
  const href = '/sign-in' + (query.toString() ? '?' + query.toString() : '');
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
        {savedCheckIn && (
          <p className="notice" role="status">
            A check-in is saved on this phone, and you are not checked in yet. Sign in to send it.
          </p>
        )}
        <Button asChild>
          <a href={href} onClick={() => chooseKeep(keep)}>
            Continue with Google <ChevronRight size={18} />
          </a>
        </Button>
        <label className="checkbox-label keep-signed-in">
          <input type="checkbox" checked={keep} onChange={(e) => changeKeep(e.target.checked)} />
          Keep me signed in on this device
        </label>
        <p className="muted small">
          Use the Google account on your organization’s roster. On a shared computer, untick “Keep me signed in”.
        </p>
        <p className="small entry-links">
          <Link to="/privacy">Privacy</Link>
        </p>
      </div>
    </main>
  );
}
