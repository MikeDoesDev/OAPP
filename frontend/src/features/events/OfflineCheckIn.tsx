import {useState, type FormEvent} from 'react';
import {QrCode, WifiOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {RememberedMember} from '@/features/auth/remembered';
import {SavedNotice} from '@/features/events/CheckIn';
import * as queue from '@/features/events/checkInQueue';
import {usePendingCheckIns} from '@/features/events/PendingCheckIns';

/**
 * A check-in link opened with no signal at all (T48). Nothing is known about the event, so this only saves the
 * check-in for the member this phone remembers, through the same queue as T14. The normal check-in screen takes over
 * once the server answers, and shows what it said.
 */
export function OfflineCheckIn({
  token,
  code,
  member,
  notYou,
  setNotYou,
}: {
  token: string;
  code: string | null;
  member: RememberedMember;
  notYou: boolean;
  setNotYou: (notYou: boolean) => void;
}) {
  const saved = usePendingCheckIns(member.id).list.some((e) => e.token === token && !e.problem);
  const [savedNow, setSavedNow] = useState(false);
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (queue.save({memberId: member.id, token, code, savedAt: Date.now(), title: '', eventId: ''})) setSavedNow(true);
    else setError("You're not checked in yet. This browser can't save the check-in. Try again when you have signal.");
  }

  /** Someone else is holding the phone: a check-in they just saved by mistake goes; one saved earlier stays. */
  function someoneElse() {
    if (savedNow) queue.remove({memberId: member.id, token});
    setSavedNow(false);
    setError('');
    setNotYou(true);
  }

  return (
    <section className="check-in-board" aria-labelledby="check-in-title">
      <p className="board-eyebrow">
        <QrCode size={16} aria-hidden="true" /> Event check-in
      </p>
      <h1 id="check-in-title">Check in to your event</h1>

      {notYou ? (
        <>
          <div className="board-notice" role="status">
            <WifiOff size={26} aria-hidden="true" />
            <span>
              <strong>You are not checked in.</strong>
              <br />
              This phone is signed in as {member.name}, so it can't save a check-in for you. When you have signal, sign
              out, sign in with your own account, and scan the code again.
            </span>
          </div>
          <Button className="board-button" onClick={() => setNotYou(false)}>
            I'm {member.name}
          </Button>
        </>
      ) : (
        <>
          {saved ? (
            <SavedNotice needsSignIn={false} />
          ) : (
            <p className="board-notice">
              <WifiOff size={26} aria-hidden="true" />
              <span>
                <strong>You're offline.</strong>
                <br />
                Your check-in can be saved on this phone and sent when you have signal.
              </span>
            </p>
          )}
          <div className="board-who">
            <span>
              {saved ? 'Saved for' : 'Saving for'} <strong>{member.name}</strong>
            </span>
            <button type="button" className="board-link" onClick={someoneElse}>
              Not you?
            </button>
          </div>
          {error && (
            <p className="board-error" role="alert">
              {error}
            </p>
          )}
          {!saved && (
            <form onSubmit={submit} className="board-form">
              <Button className="board-button">Confirm my attendance</Button>
              <p className="board-note">
                Only confirm if you are attending this event. If it has a password, you'll be asked for it when you have
                signal.
              </p>
            </form>
          )}
        </>
      )}
    </section>
  );
}
