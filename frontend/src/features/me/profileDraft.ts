import {BIO_MAX_WORDS, countWords, formatPhone, NAME_MAX, PRONOUNS_MAX, SOCIALS, STATUS_MAX, type MemberProfile, type SharedContact, type Sharing, type SocialPlatform, type StatusKind} from '@/features/me/Profile';

/**
 * The profile editor's working copy, and the rules for saving it one part at a time (T26). Each part (a field, or a
 * pair such as graduation month and year) is checked and saved on its own; the request always carries the last
 * saved value of every other part, because the server replaces the whole profile (ProfileService.save).
 */
export type StatusChoice = 'NONE' | StatusKind;

export type Draft = {
  preferredName: string;
  pronouns: string;
  statusKind: StatusChoice;
  statusText: string;
  accent: string;
  ccYear: string;
  major: string;
  gradMonth: string;
  gradYear: string;
  birthdayMonth: string;
  birthdayDay: string;
  bio: string;
  personalEmail: string;
  schoolWorkEmail: string;
  phone: string;
  socials: Record<SocialPlatform, string>;
};

export type Part =
  | 'preferredName' | 'pronouns' | 'status' | 'accent' | 'ccYear' | 'major' | 'graduation' | 'birthday' | 'bio'
  | 'personalEmail' | 'schoolWorkEmail' | 'phone' | `social-${SocialPlatform}`;

type Field = Exclude<keyof Draft, 'socials'>;

const FIELDS: Record<Exclude<Part, `social-${SocialPlatform}`>, Field[]> = {
  preferredName: ['preferredName'], pronouns: ['pronouns'], status: ['statusKind', 'statusText'], accent: ['accent'],
  ccYear: ['ccYear'], major: ['major'], graduation: ['gradMonth', 'gradYear'], birthday: ['birthdayMonth', 'birthdayDay'],
  bio: ['bio'], personalEmail: ['personalEmail'], schoolWorkEmail: ['schoolWorkEmail'], phone: ['phone'],
};

/** How the quiet "Saved" line names a part. */
export function partLabel(part: Part): string {
  if (part.startsWith('social-')) return SOCIALS.find((s) => 'social-' + s.key === part)?.label ?? 'Social';
  return ({
    preferredName: 'Display name', pronouns: 'Pronouns', status: 'Status', accent: 'Color', ccYear: 'CC class',
    major: 'Major', graduation: 'Graduation', birthday: 'Birthday', bio: 'About me', personalEmail: 'Personal email',
    schoolWorkEmail: 'School/work email', phone: 'Phone',
  } as Record<string, string>)[part];
}

const text = (value: string | null | undefined) => value ?? '';
const num = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

export function draftOf(p: MemberProfile): Draft {
  return {
    preferredName: text(p.preferred_name), pronouns: text(p.pronouns), statusKind: p.status_kind ?? 'NONE',
    statusText: text(p.status_text), accent: text(p.accent), ccYear: num(p.cc_year), major: text(p.major),
    gradMonth: num(p.grad_month), gradYear: num(p.grad_year), birthdayMonth: num(p.birthday_month),
    birthdayDay: num(p.birthday_day), bio: text(p.bio), personalEmail: text(p.personal_email),
    schoolWorkEmail: text(p.school_work_email), phone: p.phone ? formatPhone(p.phone) : '',
    socials: Object.fromEntries(SOCIALS.map((s) => [s.key, text(p.socials?.[s.key])])) as Record<SocialPlatform, string>,
  };
}

const platformOf = (part: Part) => (part.startsWith('social-') ? (part.slice('social-'.length) as SocialPlatform) : null);

/** `base` with one part taken from `from`. */
export function withPart(part: Part, base: Draft, from: Draft): Draft {
  const platform = platformOf(part);
  if (platform) return {...base, socials: {...base.socials, [platform]: from.socials[platform]}};
  const next = {...base};
  for (const field of FIELDS[part as keyof typeof FIELDS]) (next[field] as string) = from[field];
  return next;
}

export function samePart(part: Part, a: Draft, b: Draft): boolean {
  const platform = platformOf(part);
  if (platform) return a.socials[platform].trim() === b.socials[platform].trim();
  return FIELDS[part as keyof typeof FIELDS].every((field) => a[field].trim() === b[field].trim());
}

/**
 * Whether a part is ready to save: a pair needs both halves or neither, and a custom status needs its words. An
 * unfinished part waits, without a message, until the member finishes it or leaves the editor.
 */
export function isFinished(part: Part, d: Draft): boolean {
  if (part === 'graduation') return !d.gradMonth === !d.gradYear;
  if (part === 'birthday') return !d.birthdayMonth === !d.birthdayDay;
  if (part === 'status') return d.statusKind !== 'CUSTOM' || d.statusText.trim() !== '';
  return true;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const HANDLE = /^@?[A-Za-z0-9._-]{1,60}$/u;
const chars = (value: string) => Array.from(value.trim()).length;

/** What's wrong with a part, in the server's words where it has them; null when it can be saved. */
export function checkPart(part: Part, d: Draft): string | null {
  const platform = platformOf(part);
  if (platform) {
    const handle = d.socials[platform].trim();
    return handle && !HANDLE.test(handle) ? 'Enter just your username, like jsmith or @jsmith.' : null;
  }
  switch (part) {
    case 'preferredName': return chars(d.preferredName) > NAME_MAX ? `Keep your name to ${NAME_MAX} characters.` : null;
    case 'pronouns': return chars(d.pronouns) > PRONOUNS_MAX ? `Keep your pronouns to ${PRONOUNS_MAX} characters.` : null;
    case 'status':
      if (d.statusKind === 'CUSTOM' && !d.statusText.trim()) return 'Enter a short status, or choose another option.';
      return chars(d.statusText) > STATUS_MAX ? `Keep your status to ${STATUS_MAX} characters.` : null;
    case 'major': return chars(d.major) > 80 ? 'Keep your major to 80 characters.' : null;
    case 'bio': {
      const words = countWords(d.bio);
      return words > BIO_MAX_WORDS ? `Keep About me to ${BIO_MAX_WORDS} words (you have ${words}).` : null;
    }
    case 'personalEmail':
    case 'schoolWorkEmail': {
      const value = d[part].trim();
      const label = part === 'personalEmail' ? 'personal' : 'school/work';
      return value && !EMAIL.test(value) ? `Enter a valid ${label} email, like name@example.com.` : null;
    }
    case 'phone': {
      const digits = d.phone.replace(/\D/gu, '');
      return d.phone.trim() && (digits.length < 10 || digits.length > 15) ? 'Enter a phone number with area code.' : null;
    }
    case 'graduation': return isFinished(part, d) ? null : 'Choose both a graduation month and year, or neither.';
    case 'birthday': {
      if (!isFinished(part, d)) return 'Choose both a birthday month and day, or neither.';
      const days = d.birthdayMonth ? new Date(2024, Number(d.birthdayMonth), 0).getDate() : 31;
      return Number(d.birthdayDay) > days ? "That birthday isn't a real date." : null;
    }
    default: return null;
  }
}

/** The POST /api/me/profile body for a whole draft. */
export function bodyOf(d: Draft) {
  const value = (s: string) => s.trim() || null;
  const number = (s: string) => (s ? Number(s) : null);
  return {
    preferredName: value(d.preferredName),
    pronouns: value(d.pronouns),
    statusKind: d.statusKind === 'NONE' ? null : d.statusKind,
    statusText: d.statusKind === 'CUSTOM' ? d.statusText.trim() : null,
    accent: value(d.accent),
    bio: value(d.bio),
    personalEmail: value(d.personalEmail),
    schoolWorkEmail: value(d.schoolWorkEmail),
    major: value(d.major),
    ccYear: number(d.ccYear),
    gradMonth: number(d.gradMonth),
    gradYear: number(d.gradYear),
    phone: value(d.phone),
    birthdayMonth: number(d.birthdayMonth),
    birthdayDay: number(d.birthdayDay),
    socials: Object.fromEntries(SOCIALS.map((s) => [s.key, d.socials[s.key].trim()])),
  };
}

/** The Contact section members would see: the same rules as ProfileService.sharedContact. */
export function sharedContactOf(d: Draft, signInEmail: string | undefined, sharing: Sharing, payout: MemberProfile['payout']): SharedContact {
  const contactEmails = [...new Set([d.personalEmail.trim(), d.schoolWorkEmail.trim()].filter(Boolean))];
  const emails = contactEmails.length > 0 ? contactEmails : signInEmail ? [signInEmail] : [];
  const digits = d.phone.replace(/\D/gu, '');
  return {
    emails: sharing.email ? emails : [],
    phone: sharing.phone && digits ? digits : null,
    payout: sharing.payout ? payout ?? null : null,
  };
}

/** Your profile as other members see it, with the editor's unsaved changes: the editor's live preview. */
export function previewOf(p: MemberProfile, d: Draft, sharing: Sharing, payout: MemberProfile['payout']): MemberProfile {
  const b = bodyOf(d);
  return {
    ...p,
    self: false,
    display_name: b.preferredName ?? p.roster_name ?? p.display_name,
    pronouns: b.pronouns,
    status_kind: b.statusKind,
    status_text: b.statusKind === 'CUSTOM' ? b.statusText || null : null,
    accent: b.accent,
    bio: b.bio,
    major: b.major,
    cc_year: b.ccYear,
    grad_month: b.gradMonth && b.gradYear ? b.gradMonth : null,
    grad_year: b.gradMonth && b.gradYear ? b.gradYear : null,
    birthday_month: b.birthdayMonth && b.birthdayDay ? b.birthdayMonth : null,
    birthday_day: b.birthdayMonth && b.birthdayDay ? b.birthdayDay : null,
    socials: Object.fromEntries(Object.entries(b.socials).filter(([, h]) => h).map(([k, h]) => [k, h.replace(/^@/u, '')])),
    // Others never receive these; what they see of them is the Contact section.
    phone: null,
    email: undefined,
    personal_email: undefined,
    school_work_email: undefined,
    contact_email: p.contact_email_visible === false ? null : p.contact_email,
    contact: sharedContactOf(d, p.email, sharing, payout),
  };
}
