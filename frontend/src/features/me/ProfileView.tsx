import type {ReactNode} from 'react';
import {Ghost, Instagram, Linkedin, Music2, Phone, Plus} from 'lucide-react';
import {Avatar, ccLabel, formatPhone, gradLabel, MONTHS, roleBadges, SOCIALS, StatusLine, type MemberProfile, type SocialPlatform} from '@/features/me/Profile';
import {accentStyle} from '@/features/me/accents';
import {ContactSection} from '@/features/me/ContactSection';
import {Badge, Row} from '@/components/kit';
import {telHref} from '@/features/me/contact';
import './profile.css';

const birthdayLabel = (month: number | null, day: number | null) => (month && day ? `${MONTHS[month - 1]} ${day}` : '');

/** The editor field an "Add" link opens. */
export type ProfileField = 'preferredName' | 'pronouns' | 'bio' | 'ccYear' | 'major' | 'graduation' | 'birthday' | 'phone' | 'personalEmail' | 'schoolWorkEmail' | 'socials';

/** X has no icon in the icon set: its mark, drawn in the same 24px stroke style. */
function XMark({size}: {size: number}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 4l16 16M20 4L4 20" />
    </svg>
  );
}

const SOCIAL_ICON: Record<SocialPlatform, (props: {size: number}) => ReactNode> = {
  instagram: ({size}) => <Instagram size={size} aria-hidden="true" />,
  linkedin: ({size}) => <Linkedin size={size} aria-hidden="true" />,
  snapchat: ({size}) => <Ghost size={size} aria-hidden="true" />,
  x: XMark,
  tiktok: ({size}) => <Music2 size={size} aria-hidden="true" />,
};

/**
 * A profile: your own on Me, other members' on People, and the live preview in the editor. A band in the member's
 * color, a large photo, name, pronouns and status, role badges from the data, About me, details, Contact (only what
 * the owner shares), socials as chips, and when they joined. On someone else's profile empty details are left out;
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
  const badges = roleBadges(p);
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
    <div className="profile accented" style={accentStyle(p.accent)}>
      <div className="profile-band" aria-hidden="true" />
      <div className="profile-head">
        <Avatar member={p} size={96} version={version}/>
        <div className="profile-identity">
          <Name className="profile-name">{p.display_name}</Name>
          {p.pronouns
            ? <p className="profile-pronouns"><span className="sr-only">Pronouns: </span>{p.pronouns}</p>
            : own && onAdd && <p className="profile-pronouns">{add('pronouns', 'pronouns')}</p>}
          <StatusLine kind={p.status_kind} text={p.status_text}/>
        </div>
      </div>
      {(badges.length > 0 || p.mentoring || p.career_questions || extraChips) && (
        <ul className="role-chips" aria-label="Roles">
          {badges.map((b) => <li key={b.label}><Badge tone={b.tone}>{b.label}</Badge></li>)}
          {p.mentoring && <li><Badge>Open to mentoring</Badge></li>}
          {p.career_questions && <li><Badge>Open to career questions</Badge></li>}
          {extraChips && <li>{extraChips}</li>}
        </ul>
      )}
      {actions && <div className="profile-actions">{actions}</div>}
      {(p.bio || (own && onAdd)) && (
        <section className="profile-about" aria-label="About me">
          <h3 className="profile-subhead">About me</h3>
          {p.bio
            ? <p className="profile-bio">{p.bio}</p>
            : <p className="profile-bio muted">Add a few lines so members know who you are. {add('bio', 'About me')}</p>}
        </section>
      )}
      {shown.length > 0 && (
        <ul className="card-rows pairs profile-rows" aria-label="Details">
          {shown.map(([label, value, field]) => <Row key={label} title={label} trailing={value || add(field, label)} />)}
        </ul>
      )}
      {work.length > 0 && (
        <ul className="card-rows pairs profile-rows" aria-label="Work and contact">
          {work.map(([label, value]) => <Row key={label} title={label} trailing={value} />)}
        </ul>
      )}
      {contact.length > 0 && (
        <>
          <h3 className="profile-subhead">Contact <span className="muted small">· {p.sharing?.email ? 'shared with members' : 'only you see your emails'}</span></h3>
          <ul className="card-rows pairs profile-rows" aria-label="Contact">
            {contact.map(([label, value, field]) => <Row key={label} title={label} trailing={value || (field ? add(field, label) : null)} />)}
          </ul>
        </>
      )}
      {!own && <ContactSection contact={p.contact}/>}
      {(socials.length > 0 || own) && (
        <section className="profile-socials" aria-label="Socials">
          <h3 className="profile-subhead">Socials</h3>
          {socials.length === 0
            ? <p className="muted small">No socials linked yet. {add('socials', 'socials')}</p>
            : (
              <ul className="socials">
                {socials.map(s => (
                  <li key={s.key}>
                    <a className="social-link" href={s.url(p.socials[s.key]!)} target="_blank" rel="noopener noreferrer">
                      <span className="social-icon">{SOCIAL_ICON[s.key]({size: 16})}</span>
                      <span className="sr-only">{s.label} </span>@{p.socials[s.key]}
                    </a>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
      {p.member_since && <p className="muted small profile-since">Member since {p.member_since}</p>}
    </div>
  );
}
