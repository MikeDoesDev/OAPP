import type {ReactNode} from 'react';
import {ExternalLink, Phone, Plus} from 'lucide-react';
import {Avatar, ccLabel, formatPhone, gradLabel, MONTHS, SOCIALS, StatusLine, type MemberProfile} from '@/features/me/Profile';
import {ContactSection} from '@/features/me/ContactSection';
import {telHref} from '@/features/me/contact';

const birthdayLabel = (month: number | null, day: number | null) => (month && day ? `${MONTHS[month - 1]} ${day}` : '');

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
    ['Phone', p.phone ? <a href={telHref(p.phone)}><Phone size={14} aria-hidden="true"/> {formatPhone(p.phone)}</a> : null, 'phone'],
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
          <h3 className="profile-subhead">Contact <span className="muted small">· {p.sharing?.email ? 'shared with members' : 'only you see your emails'}</span></h3>
          <ul className="me-list profile-rows" aria-label="Contact">
            {contact.map(([label, value, field]) => (
              <li key={label}><span>{label}</span><span className="me-value small">{value || (field ? add(field, label) : null)}</span></li>
            ))}
          </ul>
        </>
      )}
      {!own && <ContactSection contact={p.contact}/>}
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
