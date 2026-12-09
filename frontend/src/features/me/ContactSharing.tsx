import {useEffect, useId, useRef, useState} from 'react';
import {useToast} from '@/components/feedback';
import {api} from '@/lib/api';
import {formatPhone, type MemberProfile, type Sharing} from '@/features/me/Profile';
import {contactItems, SHARE_KEYS, sharingSummary, type ShareKey} from '@/features/me/contact';
import './contact.css';

const NOTHING: Sharing = {email: false, phone: false, payout: false};

/** What each box would share, so nobody ticks a box without knowing what members will see. */
function describe(p: MemberProfile): Record<ShareKey, {label: string; value: string}> {
  const contactEmails = [p.personal_email, p.school_work_email].filter((e): e is string => !!e);
  const emails = contactEmails.length > 0 ? contactEmails : p.email ? [p.email] : [];
  const [payout] = contactItems({emails: [], phone: null, payout: p.payout ?? null});
  return {
    email: {label: emails.length > 1 ? 'Emails' : 'Email', value: emails.join(', ') || 'No email yet'},
    phone: {label: 'Phone', value: p.phone ? formatPhone(p.phone) : 'No phone yet. Add it with Edit profile.'},
    payout: payout
      ? {label: payout.label, value: payout.text}
      : {label: 'Venmo or Zelle', value: 'None saved yet. Add one in Edit profile.'},
  };
}

/**
 * Me → Privacy: "Share my contact info with members" (D18). One switch for everything, with a box per item under
 * it; they stay in step both ways. Each change shows at once and is put back, with a message, if the server says no.
 */
export function ContactSharing({profile, onSaved, onChange}: {
  profile: MemberProfile;
  onSaved: () => void;
  /** Each change as it shows, and again if it's put back: the editor's live preview follows it. */
  onChange?: (sharing: Sharing) => void;
}) {
  const [sharing, setSharing] = useState<Sharing>(profile.sharing ?? NOTHING);
  useEffect(() => {
    onChange?.(sharing);
  }, [sharing, onChange]);
  const master = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const summaryId = useId();
  const items = describe(profile);
  const on = SHARE_KEYS.filter((key) => sharing[key]).length;
  const partly = on > 0 && on < SHARE_KEYS.length;

  // A partly-on switch is "mixed" to screen readers, and the summary under it says which items are on.
  useEffect(() => {
    if (master.current) master.current.indeterminate = partly;
  }, [partly]);

  async function change(next: Partial<Sharing>) {
    const before = Object.fromEntries(Object.keys(next).map((key) => [key, sharing[key as ShareKey]])) as Partial<Sharing>;
    setSharing((current) => ({...current, ...next}));
    try {
      await api.post('/api/me/profile/sharing', next);
      toast.success('Saved');
      onSaved();
    } catch (e) {
      setSharing((current) => ({...current, ...before}));
      toast.error(`Not saved, so it's back the way it was. ${(e as Error).message}`);
    }
  }

  const all = (value: boolean) => Object.fromEntries(SHARE_KEYS.map((key) => [key, value])) as Sharing;

  return (
    <div className="contact-sharing">
      <label className="checkbox-label share-all">
        <input ref={master} type="checkbox" checked={on === SHARE_KEYS.length} aria-describedby={summaryId} onChange={(e) => void change(all(e.target.checked))} />
        Share my contact info with members
      </label>
      <p id={summaryId} className="muted small share-summary">
        {sharingSummary(sharing)}
      </p>
      <ul className="share-items" aria-label="What to share">
        {SHARE_KEYS.map((key) => (
          <li key={key}>
            <label className="checkbox-label">
              <input type="checkbox" checked={sharing[key]} onChange={(e) => void change({[key]: e.target.checked})} />
              <span className="share-text">
                <span>{items[key].label}</span>
                <span className="muted small">{items[key].value}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
