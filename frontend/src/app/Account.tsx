import {useEffect} from 'react';
import {useSession} from '@/app/session';
import {Avatar, type MemberProfile} from '@/features/me/Profile';
import {isWithin, Link, usePath} from '@/lib/router';
import {useLiveQuery, ONCE} from '@/lib/useLiveQuery';

const CHANGED = 'profile-changed';

/** Tell the header and sidebar that your name or photo changed, so they show the new one at once. */
export function announceProfileChange() {
  window.dispatchEvent(new Event(CHANGED));
}

export type Identity = {id: string; display_name: string; has_photo: boolean; photo_revision: string | null};

/** Your chosen name and photo for the app's chrome. Falls back to the roster name until the profile loads. */
export function useAccount(): Identity {
  const {member} = useSession();
  const profile = useLiveQuery<MemberProfile>('/api/me/profile', ONCE);
  const {refresh} = profile;
  useEffect(() => {
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);
  const p = profile.data && typeof profile.data.id === 'string' ? profile.data : null;
  return {
    id: p?.id ?? member.id,
    display_name: p?.display_name || member.displayName,
    has_photo: !!p?.has_photo,
    photo_revision: p?.photo_revision ?? null,
  };
}

/** Sidebar footer: your picture and name, opening Me. Sign out sits beside it as its own control. */
export function AccountLink({account}: {account: Identity}) {
  const {isOfficer} = useSession();
  const path = usePath();
  const here = isWithin('/me', path);
  return (
    <Link to="/me" className={'account-link' + (here ? ' active' : '')} aria-current={here ? 'page' : undefined}>
      <Avatar member={account} size={40} />
      <span className="account-text">
        <strong>{account.display_name}</strong>
        <span className="muted">{isOfficer ? 'Officer account' : 'Member account'} · Me</span>
      </span>
    </Link>
  );
}

/** A 44 px picture button that opens Me: the phone header, and the desktop header when the sidebar is closed. */
export function AccountAvatarLink({account, className = ''}: {account: Identity; className?: string}) {
  const path = usePath();
  const here = isWithin('/me', path);
  return (
    <Link to="/me" className={'account-avatar ' + className} aria-current={here ? 'page' : undefined}>
      <Avatar member={account} size={36} />
      <span className="sr-only">Me: {account.display_name}</span>
    </Link>
  );
}
