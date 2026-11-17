import {useMemo, useState, type FormEvent, type ReactNode} from 'react';
import {ExternalLink, Phone, Search, Users} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {EmptyState, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {useLiveQuery,ONCE} from '@/lib/useLiveQuery';
import {Link} from '@/lib/router';

export type Socials = Partial<Record<SocialPlatform, string>>;
export type SocialPlatform = 'instagram' | 'linkedin' | 'snapchat' | 'x' | 'tiktok';

export type MemberProfile = {
  id: string;
  display_name: string;
  role: 'member' | 'officer';
  /** Leadership positions held, e.g. "President, Treasurer"; null for none. */
  positions?: string | null;
  email?: string;
  major: string | null;
  cc_year: number | null;
  grad_month: number | null;
  grad_year: number | null;
  birthday_month: number | null;
  birthday_day: number | null;
  phone: string | null;
  phone_visible: boolean;
  has_photo: boolean;
  socials: Socials;
  self?: boolean;
};

export type DirectoryEntry = Pick<MemberProfile, 'id' | 'display_name' | 'role' | 'positions' | 'major' | 'cc_year' | 'grad_month' | 'grad_year' | 'has_photo'>;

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
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** Profile photo, or initials when there is none. `version` busts the cache after an upload. */
export function Avatar({member, size = 48, version = 0}: {member: Pick<MemberProfile, 'id' | 'display_name' | 'has_photo'>; size?: number; version?: number}) {
  const style = {width: size, height: size, fontSize: size * 0.36};
  return member.has_photo
    ? <img className="avatar avatar-photo" style={style} src={`/api/members/${member.id}/photo?v=${version}`} alt="" loading="lazy"/>
    : <span className="avatar" style={style} aria-hidden="true">{initials(member.display_name)}</span>;
}

/** Read-only profile, used for your own profile in Me and for other members in the directory. */
export function ProfileView({profile: p, version = 0, extraChips, pageHeading = false}: {profile: MemberProfile; version?: number; extraChips?: ReactNode; pageHeading?: boolean}) {
  const Name = pageHeading ? 'h1' : 'h2';
  const subtitle = [ccLabel(p.cc_year), p.major].filter(Boolean).join(' · ');
  const socials = SOCIALS.filter(s => p.socials?.[s.key]);
  const rows: Array<[string, ReactNode]> = [
    ['CC class', ccLabel(p.cc_year)],
    ['Graduation', gradLabel(p.grad_month, p.grad_year)],
    ['Major', p.major],
    ['Birthday', birthdayLabel(p.birthday_month, p.birthday_day)],
    ['Phone', p.phone ? <a href={`tel:+${p.phone.length === 10 ? '1' + p.phone : p.phone}`}><Phone size={14} aria-hidden="true"/> {formatPhone(p.phone)}</a> : null],
  ];
  return (
    <>
      <div className="profile-head">
        <Avatar member={p} size={88} version={version}/>
        <div>
          <Name className="profile-name">{p.display_name}</Name>
          {subtitle && <p className="muted">{subtitle}</p>}
          <div className="role-chips">
            {p.positions
              ? p.positions.split(', ').map((title) => (
                  <span key={title} className="status">
                    {title}
                  </span>
                ))
              : <span className="status">{p.role === 'officer' ? 'Officer' : 'Member'}</span>}
            {extraChips}
          </div>
        </div>
      </div>
      <ul className="me-list profile-rows">
        {rows.map(([label, value]) => (
          <li key={label}><span>{label}</span><span className="me-value">{value || <span className="muted small">Not added</span>}</span></li>
        ))}
        {p.self && p.email && <li><span>Email</span><span className="me-value small">{p.email}</span></li>}
      </ul>
      <div className="socials" aria-label="Socials">
        {socials.length === 0
          ? <p className="muted small">No socials linked yet.</p>
          : socials.map(s => (
            <a key={s.key} className="social-link" href={s.url(p.socials[s.key]!)} target="_blank" rel="noopener noreferrer">
              {s.label} <span className="muted">@{p.socials[s.key]}</span> <ExternalLink size={13} aria-hidden="true"/>
            </a>
          ))}
      </div>
    </>
  );
}

const twoDigitNow = new Date().getFullYear() % 100;
const CC_YEARS = Array.from({length: 13}, (_, i) => twoDigitNow - 6 + i);
const GRAD_YEARS = Array.from({length: 10}, (_, i) => new Date().getFullYear() - 1 + i);

/** Edit your own profile. Name and email come from the roster and are not editable here. */
export function ProfileEditor({profile: p, onSaved, onCancel}: {profile: MemberProfile; onSaved: () => void; onCancel: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phoneVisible, setPhoneVisible] = useState(p.phone_visible);
  const toast = useToast();

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (key: string) => (f.get(key) ? Number(f.get(key)) : null);
    const socials: Socials = {};
    for (const s of SOCIALS) socials[s.key] = String(f.get('social-' + s.key) ?? '');
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/profile', {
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
    <form className="event-form profile-form" onSubmit={save} aria-label="Edit profile">
      <h3 className="wide">About you</h3>
      <label>CC class
        <select name="ccYear" defaultValue={p.cc_year ?? ''}>
          <option value="">Not set</option>
          {CC_YEARS.map(y => <option key={y} value={y}>{ccLabel(y)}</option>)}
        </select>
      </label>
      <label>Major<input name="major" maxLength={80} defaultValue={p.major ?? ''} placeholder="e.g. Kinesiology"/></label>
      <label>Graduation month
        <select name="gradMonth" defaultValue={p.grad_month ?? ''}>
          <option value="">Not set</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </label>
      <label>Graduation year
        <select name="gradYear" defaultValue={p.grad_year ?? ''}>
          <option value="">Not set</option>
          {GRAD_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label>Birthday month
        <select name="birthdayMonth" defaultValue={p.birthday_month ?? ''}>
          <option value="">Not set</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </label>
      <label>Birthday day
        <select name="birthdayDay" defaultValue={p.birthday_day ?? ''}>
          <option value="">Not set</option>
          {Array.from({length: 31}, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>

      <h3 className="wide">Contact</h3>
      <label>Phone<input name="phone" type="tel" inputMode="tel" maxLength={25} defaultValue={p.phone ? formatPhone(p.phone) : ''} placeholder="(979) 555-0100"/></label>
      <label className="checkbox-label">
        <input type="checkbox" checked={phoneVisible} onChange={e => setPhoneVisible(e.target.checked)}/>
        Show my phone in the member directory
      </label>

      <h3 className="wide">Socials</h3>
      <p className="muted small wide">Add your username for any you want to share. You can link more later.</p>
      {SOCIALS.map(s => (
        <label key={s.key}>{s.label}
          <span className="prefixed"><span className="prefix">{s.prefix}</span>
            <input name={'social-' + s.key} maxLength={61} defaultValue={p.socials?.[s.key] ?? ''} autoCapitalize="off" autoCorrect="off" spellCheck={false}/>
          </span>
        </label>
      ))}

      <div className="wide">
        <Button disabled={busy}>Save profile</Button>{' '}
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      {error && <p className="notice error wide" role="alert">{error}</p>}
    </form>
  );
}

/** Upload or remove your profile photo. */
export function PhotoControls({hasPhoto, onChange}: {hasPhoto: boolean; onChange: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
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
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const form = new FormData();
          form.append('photo', file);
          void run(() => api.postForm('/api/me/profile/photo', form), 'Photo saved');
        }}/>
      </label>
      {hasPhoto && <Button variant="ghost" disabled={busy} onClick={async () => { if (await confirm({title: 'Remove your profile photo?', body: 'Members will see your initials instead.', confirmLabel: 'Remove photo', tone: 'danger'})) void run(() => api.post('/api/me/profile/photo/delete', {}), 'Photo removed'); }}>Remove photo</Button>}
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
}

/** Member directory: search, filter by CC class, open a profile. */
export function MembersPage({selected}: {selected: string | null}) {
  const list = useLiveQuery<DirectoryEntry[]>('/api/members', ONCE);
  const [query, setQuery] = useState('');
  const [cc, setCc] = useState<number | 'all'>('all');
  const members = Array.isArray(list.data) ? list.data : [];
  const classes = useMemo(() => [...new Set(members.map(m => m.cc_year).filter((y): y is number => y !== null))].sort((a, b) => a - b), [members]);
  const shown = members.filter(m =>
    (cc === 'all' || m.cc_year === cc)
    && (m.display_name + ' ' + (m.major ?? '')).toLowerCase().includes(query.trim().toLowerCase()));

  if (selected) return <MemberDetail id={selected}/>;

  return (
    <>
      <PageHeader title="Members" description={members.length ? `${members.length} active members` : 'Everyone on the roster.'} back={{to: '/me', label: 'Me'}}/>
      {list.error && <p className="notice error" role="alert">{list.error}</p>}
      <section className="panel">
        <label className="search-label"><Search size={16} aria-hidden="true"/><span className="sr-only">Search members</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or major"/>
        </label>
        {classes.length > 0 && (
          <div className="chip-row" role="group" aria-label="Filter by CC class">
            <button type="button" className={cc === 'all' ? 'chip active' : 'chip'} aria-pressed={cc === 'all'} onClick={() => setCc('all')}>All</button>
            {classes.map(y => (
              <button key={y} type="button" className={cc === y ? 'chip active' : 'chip'} aria-pressed={cc === y} onClick={() => setCc(y)}>{ccLabel(y)}</button>
            ))}
          </div>
        )}
        {!list.data && !list.error && <SkeletonRows count={5} label="Loading members"/>}
        {list.data && shown.length === 0 && (
          <EmptyState icon={Users} title={members.length === 0 ? 'No members yet' : 'No members match'}>
            {members.length === 0 ? 'Members appear here once officers add them to the roster.' : 'Try a different name, major or CC class.'}
          </EmptyState>
        )}
        <ul className="member-list">
          {shown.map(m => (
            <li key={m.id}>
              <Link className="member-row" to={'/members/' + m.id}>
                <Avatar member={m} size={44}/>
                <span className="member-text">
                  <strong>{m.display_name}</strong>
                  <span className="muted small">{[ccLabel(m.cc_year), m.major].filter(Boolean).join(' · ') || (m.role === 'officer' ? 'Officer' : 'Member')}</span>
                </span>
                {(m.positions || m.role === 'officer') && <span className="status">{m.positions ?? 'Officer'}</span>}
              </Link>
            </li>
          ))}
        </ul>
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
