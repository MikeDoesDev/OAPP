import {useEffect, useState} from 'react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Field, Row} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {Avatar} from '@/features/me/Profile';
import {acceptBuddy, endBuddy, inviteBuddy, searchBuddies, type BuddyPerson, type BuddyState} from '@/features/buddies/api';
import './buddies.css';

/** What a buddy sees, said the same way wherever someone decides to pair up. */
export const BUDDY_SEES =
  'A buddy sees your points in each category and your pace, your attendance rate this semester, and your next events ' +
  "in what you still need. Nothing else: never your requests, absences or photos. Either of you can end it at any time, " +
  "and the other just sees that there's no buddy.";

const firstName = (p: BuddyPerson) => p.display_name.split(' ')[0];

/**
 * Me → Accountability buddy: find a member and invite them, answer invitations, withdraw one, or end a pair. Each change
 * shows at once and is put back, with a message, if the server says no.
 */
export function BuddySheet({open, onClose, semester, state, onChanged}: {
  open: boolean;
  onClose: () => void;
  semester: string;
  state: BuddyState;
  onChanged: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [shown, setShown] = useState<BuddyState>(state);
  const [busy, setBusy] = useState(false);
  useEffect(() => setShown(state), [state]);

  /** Shows `next` at once, then asks the server; puts the old state back if it says no. */
  async function change(next: BuddyState, request: () => Promise<unknown>, done: string) {
    const before = shown;
    setShown(next);
    setBusy(true);
    try {
      await request();
      toast.success(done);
      onChanged();
    } catch (e) {
      setShown(before);
      toast.error(`Not saved, so it's back the way it was. ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    const buddy = shown.buddy!;
    const ok = await confirm({
      title: `End your buddy pair with ${firstName(buddy.member)}?`,
      body: `You'll both stop seeing each other's progress. ${firstName(buddy.member)} will just see that there's no buddy.`,
      confirmLabel: 'End pair',
      tone: 'danger',
    });
    if (ok) await change({...shown, buddy: null}, () => endBuddy(buddy.pairId), 'Buddy pair ended');
  }

  return (
    <Sheet open={open} onClose={onClose} title="Accountability buddy" description={BUDDY_SEES}>
      <div className="buddy-sheet">
        {shown.buddy ? (
          <>
            <ul className="card-rows">
              <Row leading={<Avatar member={shown.buddy.member} size={44} />} title={shown.buddy.member.display_name} detail="Your buddy this semester" />
            </ul>
            <Button variant="destructive" disabled={busy} onClick={() => void end()}>
              End buddy pair
            </Button>
          </>
        ) : (
          <>
            {shown.invitations.length > 0 && (
              <section aria-labelledby="buddy-invitations">
                <h3 id="buddy-invitations">Invited you</h3>
                <ul className="card-rows">
                  {shown.invitations.map((invite) => (
                    <Row
                      key={invite.pairId}
                      leading={<Avatar member={invite.member} size={44} />}
                      title={invite.member.display_name}
                      detail="Wants to be your accountability buddy"
                    >
                      <span className="buddy-actions">
                        <Button
                          disabled={busy}
                          aria-label={`Accept ${invite.member.display_name}`}
                          onClick={() =>
                            void change(
                              {...shown, invitations: [], invited: null, buddy: {pairId: invite.pairId, member: invite.member, since: new Date().toISOString(), checkedInToday: false}},
                              () => acceptBuddy(invite.pairId),
                              `You and ${firstName(invite.member)} are buddies`,
                            )
                          }
                        >
                          Accept
                        </Button>
                        <Button
                          variant="quiet"
                          disabled={busy}
                          aria-label={`Decline ${invite.member.display_name}`}
                          onClick={() =>
                            void change(
                              {...shown, invitations: shown.invitations.filter((i) => i.pairId !== invite.pairId)},
                              () => endBuddy(invite.pairId),
                              'Invitation declined',
                            )
                          }
                        >
                          Decline
                        </Button>
                      </span>
                    </Row>
                  ))}
                </ul>
              </section>
            )}
            {shown.invited ? (
              <section aria-labelledby="buddy-waiting">
                <h3 id="buddy-waiting">Invitation sent</h3>
                <ul className="card-rows">
                  <Row leading={<Avatar member={shown.invited.member} size={44} />} title={shown.invited.member.display_name} detail="Waiting for them to accept" />
                </ul>
                <Button
                  variant="secondary"
                  disabled={busy || !shown.invited.pairId}
                  onClick={() => void change({...shown, invited: null}, () => endBuddy(shown.invited!.pairId), 'Invitation withdrawn')}
                >
                  Withdraw invitation
                </Button>
              </section>
            ) : (
              <Invite
                busy={busy}
                onInvite={(member) =>
                  void change({...shown, invited: {pairId: '', member}}, () => inviteBuddy(semester, member.id), `Invitation sent to ${firstName(member)}`)
                }
              />
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Search active members by name and invite one. */
function Invite({busy, onInvite}: {busy: boolean; onInvite: (member: BuddyPerson) => void}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BuddyPerson[] | null>(null);
  const [error, setError] = useState('');
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) {
      setResults(null);
      return;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      searchBuddies(q).then(
        (found) => {
          if (!current) return;
          setResults(found);
          setError('');
        },
        (e: Error) => {
          if (current) setError(e.message);
        },
      );
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [q]);

  return (
    <section aria-labelledby="buddy-invite">
      <h3 id="buddy-invite">Invite a buddy</h3>
      <Field label="Member's name" hint="Type at least two letters." error={error}>
        <input type="search" value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
      </Field>
      {results && (
        results.length === 0 ? (
          <p className="muted small" role="status">No active member matches "{q}".</p>
        ) : (
          <ul className="card-rows" aria-label="Members you can invite">
            {results.map((member) => (
              <Row key={member.id} leading={<Avatar member={member} size={40} />} title={member.display_name}
                trailing={
                  <Button variant="secondary" disabled={busy} aria-label={`Invite ${member.display_name}`} onClick={() => onInvite(member)}>
                    Invite
                  </Button>
                }
              />
            ))}
          </ul>
        )
      )}
    </section>
  );
}
