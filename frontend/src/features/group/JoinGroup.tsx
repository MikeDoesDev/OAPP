import {useState} from 'react';
import {Clock, Users} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {requestPlacement, withdrawPlacement, type Placement} from '@/features/group/api';
import {shortDate} from '@/lib/format';
import {ApiError} from '@/lib/api';
import {Link} from '@/lib/router';

const UNASSIGNED: Placement = {state: 'UNASSIGNED', requestId: null, requestedAt: null, decidedAt: null, note: null};

/**
 * The Group tab before a member has a group: ask to join, wait for placement (and withdraw), or see a decline
 * and ask again. Group goals, members and activity only arrive once a Leadership Officer places them.
 */
export function JoinGroup({semester, placement, refresh}: {semester: string; placement?: Placement; refresh: () => void}) {
  const p = placement ?? UNASSIGNED;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
    } catch (e) {
      // 409: someone else already changed it (placed, decided). Show their state instead of an error.
      if (e instanceof ApiError && e.status === 409) toast.error((e as Error).message);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
      refresh();
    }
  }

  const request = () => run(() => requestPlacement(semester), 'Request sent');
  async function withdraw() {
    if (!p.requestId) return;
    const yes = await confirm({
      title: 'Withdraw your request?',
      body: "Your Leadership Officer won't place you until you ask again. You can ask again any time.",
      confirmLabel: 'Withdraw',
    });
    if (yes) await run(() => withdrawPlacement(semester, p.requestId!), 'Request withdrawn');
  }

  const challenge = (
    <Link className="text-action" to="/group/challenges">
      See this week's challenge
    </Link>
  );

  return (
    <section className="panel join-group" aria-labelledby="join-heading" aria-busy={busy}>
      {p.state === 'PENDING' ? (
        <>
          <p className="join-step">
            <Clock size={16} aria-hidden="true" /> Requested{p.requestedAt ? ' ' + shortDate(p.requestedAt) : ''}
          </p>
          <h2 id="join-heading">Awaiting placement</h2>
          <p>
            Your Leadership Officer will put you in a group. Your group, its goals and its activity show up here as soon as you're placed. Until
            then, you can still follow the weekly challenge.
          </p>
          <div className="join-actions">
            {challenge}
            <Button variant="secondary" disabled={busy} onClick={() => void withdraw()}>
              Withdraw request
            </Button>
          </div>
        </>
      ) : p.state === 'DECLINED' ? (
        <>
          <h2 id="join-heading">Not placed this time</h2>
          <p>
            Your request{p.requestedAt ? ` from ${shortDate(p.requestedAt)}` : ''} wasn't approved
            {p.decidedAt ? ` on ${shortDate(p.decidedAt)}` : ''}. You can ask again whenever you're ready.
          </p>
          {p.note && (
            <blockquote className="decision-note">
              <span className="muted small">Note from your Leadership Officer</span>
              {p.note}
            </blockquote>
          )}
          <div className="join-actions">
            <Button disabled={busy} onClick={() => void request()}>
              Request a group again
            </Button>
            {challenge}
          </div>
        </>
      ) : (
        <>
          <span className="join-icon" aria-hidden="true">
            <Users size={22} />
          </span>
          <h2 id="join-heading">Join a leadership group</h2>
          <p>
            Groups of a few members set personal goals, cheer each other on and take on a challenge each week. Ask to join, and your Leadership
            Officer will place you in a group for this semester. Groups never change your points.
          </p>
          <div className="join-actions">
            <Button disabled={busy} onClick={() => void request()}>
              {busy ? 'Sending…' : 'Request a group'}
            </Button>
            {challenge}
          </div>
        </>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
