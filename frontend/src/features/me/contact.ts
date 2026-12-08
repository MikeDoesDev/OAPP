import {formatPhone, type SharedContact, type Sharing} from '@/features/me/Profile';

/** One shared contact item as a profile shows it: what to read, where tapping it goes, and what Copy copies. */
export type ContactItem = {key: string; label: string; text: string; href: string | null; copy: string};

export const telHref = (digits: string) => `tel:+${digits.length === 10 ? '1' + digits : digits}`;

/** The rows of a profile's Contact section, in a fixed order: emails, phone, then Venmo or Zelle. */
export function contactItems(contact: SharedContact | null | undefined): ContactItem[] {
  if (!contact) return [];
  const items: ContactItem[] = contact.emails.map((email) => ({key: 'email-' + email, label: 'Email', text: email, href: 'mailto:' + email, copy: email}));
  if (contact.phone) {
    const text = formatPhone(contact.phone);
    items.push({key: 'phone', label: 'Phone', text, href: telHref(contact.phone), copy: text});
  }
  const payout = contact.payout;
  if (payout?.method === 'VENMO') {
    items.push({key: 'venmo', label: 'Venmo', text: '@' + payout.handle, href: 'https://venmo.com/u/' + encodeURIComponent(payout.handle), copy: '@' + payout.handle});
  } else if (payout?.method === 'ZELLE') {
    const text = /^\d{10}$/.test(payout.handle) ? formatPhone(payout.handle) : payout.handle;
    items.push({key: 'zelle', label: 'Zelle', text, href: null, copy: text});
  }
  return items;
}

/** The items the Privacy switch covers, in the order they're listed. */
export const SHARE_KEYS = ['email', 'phone', 'payout'] as const;
export type ShareKey = (typeof SHARE_KEYS)[number];

const SHARE_WORDS: Record<ShareKey, string> = {email: 'email', phone: 'phone', payout: 'Venmo or Zelle'};

/** "Sharing your email and phone with members", as words, so the switch's partly-on state is never only visual. */
export function sharingSummary(sharing: Sharing): string {
  const on = SHARE_KEYS.filter((key) => sharing[key]);
  if (on.length === 0) return 'Not sharing any contact info.';
  const what = on.length === SHARE_KEYS.length ? 'all of it' : 'your ' + on.map((key) => SHARE_WORDS[key]).join(' and ');
  return `Sharing ${what} with members and alumni, under Contact on your profile.`;
}
