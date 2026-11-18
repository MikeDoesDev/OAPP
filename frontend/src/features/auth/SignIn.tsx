import {ChevronRight} from 'lucide-react';
import {ThemeToggle} from '@/app/ThemeToggle';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';

/** Signed-out landing page. After Google sign-in the member returns to the screen they asked for. */
export function SignIn({error, next}: {error: string; next: string}) {
  const href = '/sign-in' + (next && next !== '/' ? '?next=' + encodeURIComponent(next) : '');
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
        <p className="muted small">Use the Google account on your organization’s roster.</p>
      </div>
    </main>
  );
}
