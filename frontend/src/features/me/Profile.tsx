import type {PayoutMethod} from '@/features/finance/api';

/**
 * The member profile: its data, the limits shared with the server, and the small pieces every screen uses (avatar,
 * status line, directory summary). The screens built from them live beside this file: ProfileView, ProfileEditor,
 * PhotoControls and MembersPage.
 */
export type Socials = Partial<Record<SocialPlatform, string>>;
export type SocialPlatform = 'instagram' | 'linkedin' | 'snapchat' | 'x' | 'tiktok';
export type StatusKind = 'ACTIVE' | 'AWAY' | 'CUSTOM';

export type MemberProfile = {
  id: string;
  /** The name members see: the member's chosen name, or the roster name when they haven't chosen one. */
  display_name: string;
  /** The member's chosen name exactly as saved; null when they use the roster name. */
  preferred_name?: string | null;
  role: 'member' | 'officer';
  /** Leadership positions held, e.g. "President, Treasurer"; null for none. */
  positions?: string | null;
  /** Google sign-in address from the roster. Only on your own profile. */
  email?: string;
  /** Optional contact addresses. Only on your own profile. */
  personal_email?: string | null;
  school_work_email?: string | null;
  bio?: string | null;
  status_kind?: StatusKind | null;
  status_text?: string | null;
  /** Optional, up to 40 characters (T26). */
  pronouns?: string | null;
  /** The profile color's preset key (accents.ts); null for the default. */
  accent?: string | null;
  /** Their group this semester; null when they have none (always for alumni). */
  group_name?: string | null;
  /** The first semester they were in a group, e.g. "Spring 2026"; null when unknown. Not in the directory list. */
  member_since?: string | null;
  major: string | null;
  cc_year: number | null;
  grad_month: number | null;
  grad_year: number | null;
  birthday_month: number | null;
  birthday_day: number | null;
  /** Only on your own profile. Others see it in `contact`, when you share it. */
  phone?: string | null;
  has_photo: boolean;
  /** Changes whenever the photo is replaced; null without a photo. */
  photo_revision?: string | null;
  socials: Socials;
  self?: boolean;
  /** Graduated (docs/decisions.md D6). */
  alumnus?: boolean;
  employer?: string | null;
  job_title?: string | null;
  industry?: string | null;
  metro_id?: string | null;
  metro_name?: string | null;
  metro_state?: string | null;
  mentoring?: boolean;
  career_questions?: boolean;
  /** Only when its owner shows it (D6c), and never in the directory list. */
  contact_email?: string | null;
  /** Your own profile only: whether members see your work contact email (D6c). */
  contact_email_visible?: boolean;
  /** Your own profile (and officers): the name on the roster, used when you clear your display name. */
  roster_name?: string | null;
  /** What its owner shares with members and alumni (D18). On your own profile, what they see. */
  contact?: SharedContact;
  /** Your own profile only: which contact items you share. */
  sharing?: Sharing;
  /** Your own profile only: your saved Venmo or Zelle, shared only if you choose. */
  payout?: {method: PayoutMethod; handle: string} | null;
};

/** The contact items a member shares (D18). Empty when they share nothing. */
export type SharedContact = {emails: string[]; phone: string | null; payout: {method: PayoutMethod; handle: string} | null};
export type Sharing = {email: boolean; phone: boolean; payout: boolean};

export type DirectoryEntry = Pick<MemberProfile, 'id' | 'display_name' | 'role' | 'positions' | 'major' | 'cc_year' | 'grad_month' | 'grad_year' | 'has_photo' | 'photo_revision' | 'status_kind' | 'status_text'
  | 'pronouns' | 'accent' | 'group_name' | 'alumnus' | 'employer' | 'job_title' | 'industry' | 'metro_id' | 'metro_name' | 'metro_state' | 'mentoring' | 'career_questions'>;

/** "Reservoir engineer, ExxonMobil · Houston" */
export function workLine(m: Pick<MemberProfile, 'employer' | 'job_title' | 'metro_name'>): string {
  const job = [m.job_title, m.employer].filter(Boolean).join(', ');
  return [job, m.metro_name].filter(Boolean).join(' · ');
}

/** A role badge: what someone does here, from the data, never typed by the member. */
export type RoleBadge = {label: string; tone: 'brand' | 'neutral'};

/**
 * The role badges on a profile and its People card, in order: officer positions (or the role), their group this
 * semester, then their CC class.
 */
export function roleBadges(m: Pick<MemberProfile, 'role' | 'positions' | 'alumnus' | 'group_name' | 'cc_year'>): RoleBadge[] {
  const positions = (m.positions ?? '').split(',').map((title) => title.trim()).filter(Boolean);
  const badges: RoleBadge[] = positions.length > 0
    ? positions.map((label) => ({label, tone: 'brand'}))
    : m.alumnus ? [{label: 'Alumnus', tone: 'brand'}]
    : m.role === 'officer' ? [{label: 'Officer', tone: 'brand'}] : [];
  if (m.alumnus && positions.length > 0) badges.push({label: 'Alumnus', tone: 'brand'});
  if (m.group_name) badges.push({label: m.group_name, tone: 'neutral'});
  if (m.cc_year !== null && m.cc_year !== undefined) badges.push({label: ccLabel(m.cc_year), tone: 'neutral'});
  return badges;
}

type AvatarMember = Pick<MemberProfile, 'id' | 'display_name' | 'has_photo'> & {photo_revision?: string | null};

/** Limits shared with the server (ProfileUpdate.java). */
export const NAME_MAX = 160;
export const STATUS_MAX = 120;
export const BIO_MAX_WORDS = 150;
export const PRONOUNS_MAX = 40;

/** Words as the server counts them: runs of non-whitespace, so "don't" and "well-known" count once. */
export const countWords = (text: string) => text.split(/\s+/u).filter(Boolean).length;

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const SOCIALS: Array<{key: SocialPlatform; label: string; prefix: string; url: (h: string) => string}> = [
  {key: 'instagram', label: 'Instagram', prefix: 'instagram.com/', url: h => `https://www.instagram.com/${h}`},
  {key: 'linkedin', label: 'LinkedIn', prefix: 'linkedin.com/in/', url: h => `https://www.linkedin.com/in/${h}`},
  {key: 'snapchat', label: 'Snapchat', prefix: 'snapchat.com/add/', url: h => `https://www.snapchat.com/add/${h}`},
  {key: 'x', label: 'X', prefix: 'x.com/', url: h => `https://x.com/${h}`},
  {key: 'tiktok', label: 'TikTok', prefix: 'tiktok.com/@', url: h => `https://www.tiktok.com/@${h}`},
];

export const ccLabel = (year: number | null) => (year === null || year === undefined ? '' : `CC ${String(year).padStart(2, '0')}`);
export const gradLabel = (month: number | null, year: number | null) => (month && year ? `${MONTHS[month - 1]} ${year}` : '');

export function formatPhone(digits: string): string {
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : '+' + digits;
}

export function initials(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const letter = (word: string | undefined) => (word ? Array.from(word)[0] ?? '' : '');
  return (letter(parts[0]) + (parts.length > 1 ? letter(parts[parts.length - 1]) : '')).toUpperCase() || '?';
}

/** Profile photo, or initials when there is none. The photo revision (or `version`) makes a replaced photo show at once. */
export function Avatar({member, size = 48, version = 0}: {member: AvatarMember; size?: number; version?: number}) {
  const style = {width: size, height: size, fontSize: size * 0.36};
  return member.has_photo
    ? <img className="avatar avatar-photo" style={style} src={`/api/members/${member.id}/photo?v=${member.photo_revision ?? version}`} alt="" loading="lazy"/>
    : <span className="avatar" style={style} aria-hidden="true">{initials(member.display_name)}</span>;
}

const STATUS_LABEL: Record<StatusKind, string> = {ACTIVE: 'Active', AWAY: 'Away', CUSTOM: 'Custom'};

/** A member's own status, always as words; the dot only repeats it. Nothing when unset. */
export function StatusLine({kind, text}: {kind?: StatusKind | null; text?: string | null}) {
  if (!kind) return null;
  const label = kind === 'CUSTOM' ? text || 'Custom' : STATUS_LABEL[kind];
  return (
    <p className="member-status">
      <span className={'status-dot ' + kind.toLowerCase()} aria-hidden="true" />
      <span className="sr-only">Status: </span>
      {label}
    </p>
  );
}

/** Name, pronouns, a short line and status: the summary on People and the alumni map. The CC class is a badge. */
export function MemberSummary({member, size = 44}: {member: DirectoryEntry; size?: number}) {
  const line = member.alumnus
    ? ['Alumnus', workLine(member) || gradLabel(member.grad_month, member.grad_year)].filter(Boolean).join(' · ')
    : member.major || (member.role === 'officer' ? 'Officer' : 'Member');
  return (
    <>
      <Avatar member={member} size={size}/>
      <span className="member-text">
        <strong>{member.display_name}{member.pronouns && <span className="member-pronouns"> {member.pronouns}</span>}</strong>
        <span className="muted small">{line}</span>
        <StatusLine kind={member.status_kind} text={member.status_text}/>
      </span>
    </>
  );
}
