import {useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';
import {Link} from '@/lib/router';

/**
 * Signed-out landing page. After Google sign-in the member returns to the screen they asked for.
 * "Keep me signed in on this device" (on by default) keeps the installed app signed in between opens.
 */
export function SignIn({error, next}: {error: string; next: string}) {
  const [keep, setKeep] = useState(true);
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
        <Button asChild>
          <a href={href}>
            Continue with Google <ChevronRight size={18} />
          </a>
        </Button>
        <label className="checkbox-label keep-signed-in">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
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
