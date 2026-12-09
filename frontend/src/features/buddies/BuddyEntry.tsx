import {useState} from 'react';
import {HeartHandshake} from 'lucide-react';
import {Row} from '@/components/kit';
import {useSession} from '@/app/session';
import {navigate} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {buddyPaths, type BuddyState} from '@/features/buddies/api';
import {BuddySheet} from '@/features/buddies/BuddySheet';

/** What the Me row says about your buddy situation. */
export function buddySummary(state: BuddyState | null): string {
  if (!state) return 'Loading…';
  if (state.buddy) return `You and ${state.buddy.member.display_name} keep each other on track`;
  if (state.invitations.length === 1) return `${state.invitations[0].member.display_name} invited you`;
  if (state.invitations.length > 1) return `${state.invitations.length} members invited you`;
  if (state.invited) return `Waiting for ${state.invited.member.display_name} to accept`;
  return 'Pair up with a friend to keep each other on track';
}

/**
 * Me's one buddy entry (T27), a row in "My records". While officers have buddies switched off it only says they're
 * coming. Alumni never see it (D6d). /me?buddy=1 (from a notification) opens the sheet.
 */
export function BuddyEntry({semester}: {semester: string | null}) {
  const {member} = useSession();
  const on = !!member.buddies && !!semester;
  const state = useLiveQuery<BuddyState>(on ? buddyPaths.state(semester!) : null, CALM);
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).has('buddy'));
  if (member.alumnus) return null;
  if (!on) {
    return <Row icon={HeartHandshake} title="Coming soon: accountability buddies" detail="Pair up with a friend to keep each other on track." />;
  }
  const close = () => {
    setOpen(false);
    if (window.location.search) navigate('/me', {replace: true, keepScroll: true});
  };
  return (
    <>
      <Row
        icon={HeartHandshake}
        tone={state.data && state.data.invitations.length > 0 && !state.data.buddy ? 'info' : undefined}
        title="Accountability buddy"
        detail={state.error || buddySummary(state.data)}
        onClick={() => setOpen(true)}
      />
      {state.data && <BuddySheet open={open} onClose={close} semester={semester!} state={state.data} onChanged={state.refresh} />}
    </>
  );
}
