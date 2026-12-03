import {lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {ExternalLink, List, Map as MapIcon, Phone, Plus, Search, Users} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {EmptyState, Field, PageHeader, Segmented, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {useLiveQuery,ONCE} from '@/lib/useLiveQuery';
import {Link, navigate} from '@/lib/router';
import {useStored} from '@/lib/stored';

/** Loaded only when someone opens the map, so the boundary data never slows the rest of the app. */
const AlumniMap = lazy(() => import('@/features/me/AlumniMap'));
import {PhotoCropper} from '@/features/me/PhotoCropper';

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
  major: string | null;
  cc_year: number | null;
  grad_month: number | null;
  grad_year: number | null;
  birthday_month: number | null;
  birthday_day: number | null;
  phone: string | null;
  phone_visible: boolean;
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
};

export type DirectoryEntry = Pick<MemberProfile, 'id' | 'display_name' | 'role' | 'positions' | 'major' | 'cc_year' | 'grad_month' | 'grad_year' | 'has_photo' | 'photo_revision' | 'status_kind' | 'status_text'
  | 'alumnus' | 'employer' | 'job_title' | 'industry' | 'metro_id' | 'metro_name' | 'metro_state' | 'mentoring' | 'career_questions'>;

/** "Reservoir engineer, ExxonMobil · Houston" */
export function workLine(m: Pick<MemberProfile, 'employer' | 'job_title' | 'metro_name'>): string {
  const job = [m.job_title, m.employer].filter(Boolean).join(', ');
  return [job, m.metro_name].filter(Boolean).join(' · ');
}

type AvatarMember = Pick<MemberProfile, 'id' | 'display_name' | 'has_photo'> & {photo_revision?: string | null};

/** Limits shared with the server (ProfileUpdate.java). */
export const NAME_MAX = 160;
export const STATUS_MAX = 120;
export const BIO_MAX_WORDS = 150;

/** Words as the server counts them: runs of non-whitespace, so "don't" and "well-known" count once. */
export const countWords = (text: string) => text.split(/\s+/u).filter(Boolean).length;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const SOCIALS: Array<{key: SocialPlatform; label: string; prefix: string; url: (h: string) => string}> = [
  {key: 'instagram', label: 'Instagram', prefix: 'instagram.com/', url: h => `https://www.instagram.com/${h}`},
  {key: 'linkedin', label: 'LinkedIn', prefix: 'linkedin.com/in/', url: h => `https://www.linkedin.com/in/${h}`},
  {key: 'snapchat', label: 'Snapchat', prefix: 'snapchat.com/add/', url: h => `https://www.snapchat.com/add/${h}`},
  {key: 'x', label: 'X', prefix: 'x.com/', url: h => `https://x.com/${h}`},
  {key: 'tiktok', label: 'TikTok', prefix: 'tiktok.com/@', url: h => `https://www.tiktok.com/@${h}`},
];

export const ccLabel = (year: number | null) => (year === null || year === undefined ? '' : `CC ${String(year).padStart(2, '0')}`);
export const gradLabel = (month: number | null, year: number | null) => (month && year ? `${MONTHS[month - 1]} ${year}` : '');
const birthdayLabel = (month: number | null, day: number | null) => (month && day ? `${MONTHS[month - 1]} ${day}` : '');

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

/** Name, status and class line: the same summary in the directory and in the editor's preview. */
export function MemberSummary({member, size = 44}: {member: DirectoryEntry; size?: number}) {
  const line = member.alumnus
    ? ['Alumnus', workLine(member) || gradLabel(member.grad_month, member.grad_year)].filter(Boolean).join(' · ')
    : [ccLabel(member.cc_year), member.major].filter(Boolean).join(' · ') || (member.role === 'officer' ? 'Officer' : 'Member');
  return (
    <>
      <Avatar member={member} size={size}/>
      <span className="member-text">
        <strong>{member.display_name}</strong>
        <span className="muted small">{line}</span>
        <StatusLine kind={member.status_kind} text={member.status_text}/>
      </span>
    </>
  );
}

/** The editor field an "Add" link opens. */
export type ProfileField = 'preferredName' | 'bio' | 'ccYear' | 'major' | 'graduation' | 'birthday' | 'phone' | 'personalEmail' | 'schoolWorkEmail' | 'socials';

/**
 * Read-only profile: your own on Me, and other members' in the directory.
 * Leads with the picture, name, status and bio. On someone else's profile, empty details are left out;
 * on your own, each empty detail offers a way to add it.
 */
export function ProfileView({profile: p, version = 0, extraChips, pageHeading = false, actions, onAdd}: {
  profile: MemberProfile;
  version?: number;
  extraChips?: ReactNode;
  pageHeading?: boolean;
  /** Shown under the header, e.g. the Edit profile button. */
  actions?: ReactNode;
  /** Your own profile: opens the editor at a missing field. */
  onAdd?: (field: ProfileField) => void;
}) {
  const Name = pageHeading ? 'h1' : 'h2';
  const own = !!p.self;
  const socials = SOCIALS.filter(s => p.socials?.[s.key]);
  const add = (field: ProfileField, label: string) =>
    own && onAdd ? (
      <button type="button" className="text-action" onClick={() => onAdd(field)}>
        <Plus size={14} aria-hidden="true"/> Add<span className="sr-only"> {label}</span>
      </button>
    ) : <span className="muted small">Not added</span>;
  const rows: Array<[string, ReactNode, ProfileField]> = [
    ['CC class', ccLabel(p.cc_year), 'ccYear'],
    ['Major', p.major, 'major'],
    ['Graduation', gradLabel(p.grad_month, p.grad_year), 'graduation'],
    ['Birthday', birthdayLabel(p.birthday_month, p.birthday_day), 'birthday'],
    ['Phone', p.phone ? <a href={`tel:+${p.phone.length === 10 ? '1' + p.phone : p.phone}`}><Phone size={14} aria-hidden="true"/> {formatPhone(p.phone)}</a> : null, 'phone'],
  ];
  const shown = own ? rows : rows.filter(([, value]) => value);
  // Work and contact (D6b-D6c). Your own are edited under "Work and how to reach you", so they're only listed for others.
  const work: Array<[string, ReactNode]> = own ? [] : ([
    ['Work', [p.job_title, p.employer].filter(Boolean).join(', ') || null],
    ['Industry', p.industry ?? null],
    ['Work city', p.metro_name ? `${p.metro_name}, ${p.metro_state}` : null],
    ['Contact email', p.contact_email ? <a href={'mailto:' + p.contact_email}>{p.contact_email}</a> : null],
  ] as Array<[string, ReactNode]>).filter(([, v]) => v);
  const contact: Array<[string, ReactNode, ProfileField | null]> = own
    ? [
        ['Google sign-in', p.email, null],
        ['Personal email', p.personal_email, 'personalEmail'],
        ['School/work email', p.school_work_email, 'schoolWorkEmail'],
      ]
    : [];

  return (
    <>
      <div className="profile-head">
        <Avatar member={p} size={88} version={version}/>
        <div className="profile-identity">
          <Name className="profile-name">{p.display_name}</Name>
          <StatusLine kind={p.status_kind} text={p.status_text}/>
          <div className="role-chips">
            {p.positions
              ? p.positions.split(', ').map((title) => (
                  <span key={title} className="status">
                    {title}
                  </span>
                ))
              : <span className="status">{p.alumnus ? 'Alumnus' : p.role === 'officer' ? 'Officer' : 'Member'}</span>}
            {p.mentoring && <span className="status">Open to mentoring</span>}
            {p.career_questions && <span className="status">Open to career questions</span>}
            {extraChips}
          </div>
        </div>
      </div>
      {p.bio
        ? <p className="profile-bio">{p.bio}</p>
        : own && onAdd && <p className="profile-bio muted">Add a short bio so members know who you are. {add('bio', 'bio')}</p>}
      {actions && <div className="profile-actions">{actions}</div>}
      {shown.length > 0 && (
        <ul className="me-list profile-rows" aria-label="Details">
          {shown.map(([label, value, field]) => (
            <li key={label}><span>{label}</span><span className="me-value">{value || add(field, label)}</span></li>
          ))}
        </ul>
      )}
      {work.length > 0 && (
        <ul className="me-list profile-rows" aria-label="Work and contact">
          {work.map(([label, value]) => (
            <li key={label}><span>{label}</span><span className="me-value">{value}</span></li>
          ))}
        </ul>
      )}
      {contact.length > 0 && (
        <>
          <h3 className="profile-subhead">Contact <span className="muted small">· only you see your emails</span></h3>
          <ul className="me-list profile-rows" aria-label="Contact">
            {contact.map(([label, value, field]) => (
              <li key={label}><span>{label}</span><span className="me-value small">{value || (field ? add(field, label) : null)}</span></li>
            ))}
          </ul>
        </>
      )}
      {(socials.length > 0 || own) && (
        <div className="socials" aria-label="Socials">
          {socials.length === 0
            ? <p className="muted small">No socials linked yet. {add('socials', 'socials')}</p>
            : socials.map(s => (
              <a key={s.key} className="social-link" href={s.url(p.socials[s.key]!)} target="_blank" rel="noopener noreferrer">
                {s.label} <span className="muted">@{p.socials[s.key]}</span> <ExternalLink size={13} aria-hidden="true"/>
              </a>
            ))}
        </div>
      )}
    </>
  );
}

const twoDigitNow = new Date().getFullYear() % 100;
const CC_YEARS = Array.from({length: 13}, (_, i) => twoDigitNow - 6 + i);
const GRAD_YEARS = Array.from({length: 10}, (_, i) => new Date().getFullYear() - 1 + i);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** The control each field (and each onboarding "missing" name) focuses. */
const FIELD_CONTROL: Record<string, string> = {
  preferredName: 'preferredName', displayName: 'preferredName', bio: 'bio', ccYear: 'ccYear', major: 'major',
  graduation: 'gradMonth', birthday: 'birthdayMonth', phone: 'phone', personalEmail: 'personalEmail',
  schoolWorkEmail: 'schoolWorkEmail', socials: 'social-instagram',
  // The getting-started checklist names fields the way the server does.
  name: 'preferredName', cc_year: 'ccYear', grad_month: 'gradMonth', grad_year: 'gradYear',
};

type StatusChoice = 'NONE' | StatusKind;
type Errors = Partial<Record<'preferredName' | 'statusText' | 'bio' | 'personalEmail' | 'schoolWorkEmail', string>>;

/** Edit your own profile, in two parts: About me and Contact. Your Google sign-in comes from the roster and isn't edited here. */
export function ProfileEditor({profile: p, onSaved, onCancel, focusField}: {profile: MemberProfile; onSaved: () => void; onCancel: () => void; focusField?: string | null}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [phoneVisible, setPhoneVisible] = useState(p.phone_visible);
  const [status, setStatus] = useState<StatusChoice>(p.status_kind ?? 'NONE');
  const [statusText, setStatusText] = useState(p.status_text ?? '');
  const [bio, setBio] = useState(p.bio ?? '');
  const form = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const words = countWords(bio);
  const overBio = words > BIO_MAX_WORDS;

  useEffect(() => {
    const name = FIELD_CONTROL[focusField ?? ''] ?? 'preferredName';
    const control = form.current?.elements.namedItem(name);
    if (control instanceof HTMLElement) {
      control.focus();
      control.scrollIntoView({block: 'center'});
    }
  }, [focusField]);

  function check(f: FormData): Errors {
    const found: Errors = {};
    const name = String(f.get('preferredName') ?? '').trim();
    if (Array.from(name).length > NAME_MAX) found.preferredName = `Keep your name to ${NAME_MAX} characters.`;
    if (status === 'CUSTOM' && !statusText.trim()) found.statusText = 'Enter a short status, or choose another option.';
    if (overBio) found.bio = `Keep your bio to ${BIO_MAX_WORDS} words (you have ${words}).`;
    for (const [key, label] of [['personalEmail', 'personal'], ['schoolWorkEmail', 'school/work']] as const) {
      const value = String(f.get(key) ?? '').trim();
      if (value && !EMAIL.test(value)) found[key] = `Enter a valid ${label} email, like name@example.com.`;
    }
    return found;
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const found = check(f);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      const control = e.currentTarget.elements.namedItem(first);
      if (control instanceof HTMLElement) control.focus();
      return;
    }
    const num = (key: string) => (f.get(key) ? Number(f.get(key)) : null);
    const text = (key: string) => String(f.get(key) ?? '').trim() || null;
    const socials: Socials = {};
    for (const s of SOCIALS) socials[s.key] = String(f.get('social-' + s.key) ?? '');
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/profile', {
        preferredName: text('preferredName'),
        statusKind: status === 'NONE' ? null : status,
        statusText: status === 'CUSTOM' ? statusText.trim() : null,
        bio: bio.trim() || null,
        personalEmail: text('personalEmail'),
        schoolWorkEmail: text('schoolWorkEmail'),
        major: f.get('major') || null,
        ccYear: num('ccYear'),
        gradMonth: num('gradMonth'),
        gradYear: num('gradYear'),
        phone: f.get('phone') || null,
        phoneVisible,
        birthdayMonth: num('birthdayMonth'),
        birthdayDay: num('birthdayDay'),
        socials,
      });
      toast.success('Profile saved');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={form}
      className="profile-form"
      onSubmit={save}
      aria-label="Edit profile"
      noValidate
      onInput={(e) => {
        // A message about a field goes away as soon as that field is edited.
        const name = (e.target as HTMLInputElement).name as keyof Errors;
        if (errors[name]) setErrors(({[name]: _, ...rest}) => rest);
      }}
    >
      <fieldset className="profile-section">
        <legend>About me</legend>
        <Field label="Display name" optional error={errors.preferredName} hint="The name members see. Leave it blank to use the name on the roster.">
          <input name="preferredName" maxLength={NAME_MAX} defaultValue={p.preferred_name ?? ''} autoComplete="nickname" placeholder={p.preferred_name ? undefined : p.display_name}/>
        </Field>
        <div className="field">
          <span className="field-label" id="status-label">Status <span className="field-optional">(optional)</span></span>
          <Segmented<StatusChoice>
            label="Status"
            value={status}
            onChange={setStatus}
            options={[{value: 'NONE', label: 'None'}, {value: 'ACTIVE', label: 'Active'}, {value: 'AWAY', label: 'Away'}, {value: 'CUSTOM', label: 'Custom'}]}
          />
          <p className="field-hint">Only what you choose here. Members see it on your profile.</p>
        </div>
        {status === 'CUSTOM' && (
          <Field label="Your status" error={errors.statusText} hint={`${Array.from(statusText).length} of ${STATUS_MAX} characters`}>
            <input name="statusText" maxLength={STATUS_MAX} value={statusText} onChange={e => setStatusText(e.target.value.replace(/[\r\n]+/g, ' '))} placeholder="e.g. Studying for finals"/>
          </Field>
        )}
        <Field label="Bio" optional error={errors.bio} hint={<span aria-live="polite" className={overBio ? 'over-limit' : undefined}>{words} of {BIO_MAX_WORDS} words</span>}>
          <textarea name="bio" rows={4} value={bio} onChange={e => setBio(e.target.value)} placeholder="Where you're from, what you study, what you're into."/>
        </Field>
        <div className="form-pair">
          <Field label="CC class" optional>
            <select name="ccYear" defaultValue={p.cc_year ?? ''}>
              <option value="">Not set</option>
              {CC_YEARS.map(y => <option key={y} value={y}>{ccLabel(y)}</option>)}
            </select>
          </Field>
          <Field label="Major" optional>
            <input name="major" maxLength={80} defaultValue={p.major ?? ''} placeholder="e.g. Kinesiology"/>
          </Field>
          <Field label="Graduation month" optional>
            <select name="gradMonth" defaultValue={p.grad_month ?? ''}>
              <option value="">Not set</option>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </Field>
          <Field label="Graduation year" optional>
            <select name="gradYear" defaultValue={p.grad_year ?? ''}>
              <option value="">Not set</option>
              {GRAD_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Field label="Birthday month" optional>
            <select name="birthdayMonth" defaultValue={p.birthday_month ?? ''}>
              <option value="">Not set</option>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </Field>
          <Field label="Birthday day" optional>
            <select name="birthdayDay" defaultValue={p.birthday_day ?? ''}>
              <option value="">Not set</option>
              {Array.from({length: 31}, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset className="profile-section">
        <legend>Contact</legend>
        <div className="field">
          <span className="field-label">Google sign-in</span>
          <p className="readonly-value">{p.email}</p>
          <p className="field-hint">How you sign in. It comes from the officer roster and doesn't change here.</p>
        </div>
        <div className="form-pair">
          <Field label="Personal email" optional error={errors.personalEmail} hint="Only you can see it.">
            <input name="personalEmail" type="email" inputMode="email" maxLength={254} autoComplete="email" defaultValue={p.personal_email ?? ''}/>
          </Field>
          <Field label="School/work email" optional error={errors.schoolWorkEmail} hint="Only you can see it.">
            <input name="schoolWorkEmail" type="email" inputMode="email" maxLength={254} defaultValue={p.school_work_email ?? ''}/>
          </Field>
          <Field label="Phone" optional>
            <input name="phone" type="tel" inputMode="tel" maxLength={25} defaultValue={p.phone ? formatPhone(p.phone) : ''} placeholder="(979) 555-0100"/>
          </Field>
        </div>
        <label className="checkbox-label">
          <input type="checkbox" checked={phoneVisible} onChange={e => setPhoneVisible(e.target.checked)}/>
          Show my phone in the member directory
        </label>
        <h4 className="profile-subhead">Socials</h4>
        <p className="muted small">Add your username for any you want to share.</p>
        <div className="form-pair">
          {SOCIALS.map(s => (
            <label key={s.key} className="social-field">{s.label}
              <span className="prefixed"><span className="prefix">{s.prefix}</span>
                <input name={'social-' + s.key} maxLength={61} defaultValue={p.socials?.[s.key] ?? ''} autoCapitalize="off" autoCorrect="off" spellCheck={false}/>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

/** Choose, crop and upload a profile photo, or remove it. The old photo stays until the new one is saved. */
export function PhotoControls({hasPhoto, onChange}: {hasPhoto: boolean; onChange: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  async function upload(jpeg: Blob) {
    const form = new FormData();
    form.append('photo', jpeg, 'profile.jpg');
    await api.postForm('/api/me/profile/photo', form);
    setFile(null);
    toast.success('Photo saved');
    onChange();
  }

  async function remove() {
    if (!(await confirm({title: 'Remove your profile photo?', body: 'Members will see your initials instead.', confirmLabel: 'Remove photo', tone: 'danger'}))) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/profile/photo/delete', {});
      toast.success('Photo removed');
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-controls">
      <label className="button button-outline file-button">
        {hasPhoto ? 'Change photo' : 'Add photo'}
        <input type="file" accept="image/jpeg,image/png" disabled={busy} className="sr-only" onChange={e => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (!chosen) return;
          if (!['image/jpeg', 'image/png'].includes(chosen.type)) {
            setError('Choose a JPEG or PNG photo.');
            return;
          }
          setError('');
          setFile(chosen);
        }}/>
      </label>
      {hasPhoto && <Button variant="ghost" disabled={busy} onClick={() => void remove()}>Remove photo</Button>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {file && <PhotoCropper file={file} onCancel={() => setFile(null)} onSave={upload}/>}
    </div>
  );
}

/** Member directory: search, filter by CC class, open a profile. */
/** "24 members · 9 alumni" */
function peopleCount(members: DirectoryEntry[]): string {
  const alumni = members.filter(m => m.alumnus).length;
  const current = members.length - alumni;
  return [current ? `${current} ${current === 1 ? 'member' : 'members'}` : '', alumni ? `${alumni} ${alumni === 1 ? 'alumnus' : 'alumni'}` : ''].filter(Boolean).join(' · ');
}

export function MembersPage({selected}: {selected: string | null}) {
  const list = useLiveQuery<DirectoryEntry[]>('/api/members', ONCE);
  const [query, setQuery] = useState('');
  // Filters are remembered on this device (mobile-ux-plan item 13); the search text isn't, so an old search never
  // hides people by surprise.
  const [cc, setCc] = useStored<number | 'all'>('people.cc', 'all');
  const [position, setPosition] = useStored<string>('people.position', '');
  const [major, setMajor] = useStored<string>('people.major', '');
  const [group, setGroup] = useStored<'all' | 'members' | 'alumni'>('people.who', 'all');
  const [industry, setIndustry] = useStored<string>('people.industry', '');
  const [openTo, setOpenTo] = useStored<boolean>('people.open-to', false);
  // The map is part of the address (?view=map), so a refresh or Back keeps it.
  const [view, setView] = useState<'list' | 'map'>(() => (new URLSearchParams(window.location.search).get('view') === 'map' ? 'map' : 'list'));
  const showView = (v: 'list' | 'map') => {
    setView(v);
    navigate('/members' + (v === 'map' ? '?view=map' : ''), {replace: true, keepScroll: true});
  };
  const members = Array.isArray(list.data) ? list.data : [];
  const classes = useMemo(() => [...new Set(members.map(m => m.cc_year).filter((y): y is number => y !== null))].sort((a, b) => a - b), [members]);
  const positionsOf = (m: DirectoryEntry) => (m.positions ?? '').split(',').map(p => p.trim()).filter(Boolean);
  const positions = useMemo(() => [...new Set(members.flatMap(positionsOf))].sort(), [members]);
  const industries = useMemo(() => [...new Set(members.map(m => m.industry).filter((v): v is string => !!v))].sort(), [members]);
  const hasAlumni = members.some(m => m.alumnus);
  const majors = useMemo(() => [...new Set(members.map(m => m.major?.trim()).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)), [members]);
  // A remembered choice that no longer exists (a position nobody holds now, a class that graduated) is dropped.
  const loaded = members.length > 0;
  useEffect(() => {
    if (!loaded) return;
    if (cc !== 'all' && !classes.includes(cc)) setCc('all');
    if (position && position !== 'any' && !positions.includes(position)) setPosition('');
    if (major && !majors.includes(major)) setMajor('');
    if (industry && !industries.includes(industry)) setIndustry('');
  }, [loaded, classes, positions, majors, industries, cc, position, major, industry, setCc, setPosition, setMajor, setIndustry]);
  const needle = query.trim().toLocaleLowerCase();
  const shown = members.filter(m =>
    (cc === 'all' || m.cc_year === cc)
    && (!position || (position === 'any' ? positionsOf(m).length > 0 || m.role === 'officer' : positionsOf(m).includes(position)))
    && (!major || m.major?.trim() === major)
    && (group === 'all' || (group === 'alumni') === !!m.alumnus)
    && (!industry || m.industry === industry)
    && (!openTo || !!m.mentoring || !!m.career_questions)
    && (m.display_name + ' ' + (m.major ?? '') + ' ' + (m.positions ?? '') + ' ' + (m.employer ?? '') + ' ' + (m.job_title ?? '') + ' ' + (m.metro_name ?? '')).toLocaleLowerCase().includes(needle));
  const filtered = needle !== '' || cc !== 'all' || position !== '' || major !== '' || group !== 'all' || industry !== '' || openTo;

  if (selected) return <MemberDetail id={selected}/>;

  return (
    <>
      <PageHeader title="People" description={members.length ? peopleCount(members) : 'Everyone on the roster.'} back={{to: '/me', label: 'Me'}}/>
      {list.error && <p className="notice error" role="alert">{list.error}</p>}
      <section className="panel">
        <label className="search-label"><Search size={16} aria-hidden="true"/><span className="sr-only">Search members</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, major, position, employer or city"/>
        </label>
        {hasAlumni && (
          <div className="view-switch">
            <Segmented
              label="Show"
              value={view}
              onChange={(v) => showView(v as 'list' | 'map')}
              options={[{value: 'list', label: 'List', Icon: List}, {value: 'map', label: 'Alumni map', Icon: MapIcon}]}
            />
          </div>
        )}
        {(positions.length > 0 || majors.length > 0 || hasAlumni) && (
          <div className="filter-row people-filters">
            {hasAlumni && view === 'list' && (
              <label>
                Who
                <select value={group} onChange={e => setGroup(e.target.value as typeof group)}>
                  <option value="all">Everyone</option>
                  <option value="members">Current members</option>
                  <option value="alumni">Alumni</option>
                </select>
              </label>
            )}
            {industries.length > 0 && (
              <label>
                Industry
                <select value={industry} onChange={e => setIndustry(e.target.value)}>
                  <option value="">Any industry</option>
                  {industries.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </label>
            )}
            {positions.length > 0 && view === 'list' && (
              <label>
                Position
                <select value={position} onChange={e => setPosition(e.target.value)}>
                  <option value="">Everyone</option>
                  <option value="any">Any officer position</option>
                  {positions.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            {majors.length > 0 && view === 'list' && (
              <label>
                Major
                <select value={major} onChange={e => setMajor(e.target.value)}>
                  <option value="">Any major</option>
                  {majors.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
            )}
            {view === 'list' && members.some(m => m.mentoring || m.career_questions) && (
              <label className="checkbox-label">
                <input type="checkbox" checked={openTo} onChange={e => setOpenTo(e.target.checked)}/>
                Open to mentoring or career questions
              </label>
            )}
          </div>
        )}
        {view === 'map' && hasAlumni && (
          <Suspense fallback={<SkeletonRows count={3} label="Loading the alumni map"/>}>
            <AlumniMap industry={industry}/>
          </Suspense>
        )}
        {classes.length > 0 && view === 'list' && (
          <div className="chip-row" role="group" aria-label="Filter by CC class">
            <button type="button" className={cc === 'all' ? 'chip active' : 'chip'} aria-pressed={cc === 'all'} onClick={() => setCc('all')}>All</button>
            {classes.map(y => (
              <button key={y} type="button" className={cc === y ? 'chip active' : 'chip'} aria-pressed={cc === y} onClick={() => setCc(y)}>{ccLabel(y)}</button>
            ))}
          </div>
        )}
        {!list.data && !list.error && <SkeletonRows count={5} label="Loading members"/>}
        {view === 'list' && list.data && filtered && (
          <p className="muted small" role="status">
            {shown.length} {shown.length === 1 ? 'person' : 'people'} match.{' '}
            <button type="button" className="link-button" onClick={() => { setQuery(''); setCc('all'); setPosition(''); setMajor(''); setGroup('all'); setIndustry(''); setOpenTo(false); }}>Clear filters</button>
          </p>
        )}
        {view === 'list' && list.data && shown.length === 0 && (
          <EmptyState icon={Users} title={members.length === 0 ? 'No members yet' : 'No members match'}>
            {members.length === 0 ? 'Members appear here once officers add them to the roster.' : 'Try a different name, or clear a filter.'}
          </EmptyState>
        )}
        {view === 'list' && <ul className="member-list">
          {shown.map(m => (
            <li key={m.id}>
              <Link className="member-row" to={'/members/' + m.id}>
                <MemberSummary member={m}/>
                {(m.positions || m.role === 'officer') && <span className="status">{m.positions ?? 'Officer'}</span>}
                {m.alumnus && <span className="status">Alumnus</span>}
              </Link>
            </li>
          ))}
        </ul>}
      </section>
    </>
  );
}

function MemberDetail({id}: {id: string}) {
  const profile = useLiveQuery<MemberProfile>('/api/members/' + id, ONCE);
  return (
    <>
      <PageHeader title="Member profile" back={{to: '/members', label: 'All members'}}/>
      {profile.error && <p className="notice error" role="alert">{profile.error}</p>}
      {!profile.data && !profile.error && <SkeletonRows count={2} label="Loading profile"/>}
      {profile.data && <section className="panel" aria-label={profile.data.display_name}><ProfileView profile={profile.data}/></section>}
    </>
  );
}
