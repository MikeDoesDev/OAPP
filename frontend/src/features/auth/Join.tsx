import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {api, ApiError} from '@/lib/api';

/** Invitation landing page: a signed-in non-member requests or completes membership. */
export function Join({token}: {token: string}) {
  const [status, setStatus] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [login, setLogin] = useState(false);
  async function join() {
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{status: string}>('/api/join/' + encodeURIComponent(token), {});
      setStatus(r.status);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setLogin(true);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="entry">
      <section className="entry-card">
        <h1>Join the organization</h1>
        <p>Use the Google email you want on the roster. Group invitations require officer approval.</p>
        {error && <p role="alert">{error}</p>}
        {status && (
          <p role="status">
            {status === 'approved'
              ? 'Membership approved. Open your dashboard.'
              : status === 'pending'
                ? 'Your request is pending officer approval. Check again later.'
                : 'Your request was declined. Contact an officer.'}
          </p>
        )}
        {login ? (
          <a href={'/sign-in?next=' + encodeURIComponent('/join/' + token)}>Continue with Google</a>
        ) : (
          <Button disabled={busy} onClick={join}>
            {busy ? 'Checking…' : status ? 'Check request status' : 'Continue / request membership'}
          </Button>
        )}
        <p>
          <a href="/">Open dashboard</a>
        </p>
      </section>
    </main>
  );
}
