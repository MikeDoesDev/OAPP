import {useState} from 'react';
import {announceProfileChange} from '@/app/Account';
import {useSession} from '@/app/session';
import {Link, navigate} from '@/lib/router';
import {BookOpen, CalendarDays, Check, ChevronRight, ClipboardList, Contact, LogOut, Monitor, Moon, ShieldCheck, Sun, Users} from 'lucide-react';
import {Fold, PageHeader, Skeleton} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {IosInstallSteps, useInstall} from '@/app/InstallHint';
import {PaceBadge, type Standing} from '@/features/progress/Pace';
import {useTheme, type ThemeChoice} from '@/lib/theme';
import {WorkProfile} from '@/features/me/WorkProfile';
import {Avatar, type MemberProfile} from '@/features/me/Profile';
import {ProfileView} from '@/features/me/ProfileView';
import {ProfileEditor} from '@/features/me/ProfileEditor';
import {ContactSharing} from '@/features/me/ContactSharing';
import {PhotoControls} from '@/features/me/PhotoControls';
import {CalendarFeedSettings, NotificationPreferences, PhoneNotifications} from '@/features/notifications';
import {GettingStartedLink} from '@/features/onboarding/GettingStarted';

type Progress = {categories: Record<string, Standing>};

const THEMES: Array<[ThemeChoice, string, typeof Sun]> = [
  ['light', 'Light', Sun],
  ['dark', 'Dark', Moon],
  ['system', 'System', Monitor],
];

/** Profile, this semester at a glance, app install status, appearance and sign out. */
export function MePage() {
  const {member, semester: selected, semesterName, signOut} = useSession();
  const semester = selected || null;
  const profile = useLiveQuery<MemberProfile>('/api/me/profile', ONCE);
  // /me?edit=1&field=ccYear opens the editor at that field (used by the getting-started checklist).
  const [editing, setEditing] = useState<{field: string | null} | null>(() => {
    const query = new URLSearchParams(window.location.search);
    return query.get('edit') ? {field: query.get('field')} : null;
  });
  const stopEditing = () => {
    setEditing(null);
    if (window.location.search) navigate('/me', {replace: true, keepScroll: true});
  };
  const [photoVersion, setPhotoVersion] = useState(0);
  const progress = useLiveQuery<Progress>(semester ? '/api/me/progress?semesterId=' + semester : null, CALM);
  const attendance = useLiveQuery<Array<{revoked: boolean}>>(semester ? '/api/me/attendance?semesterId=' + semester : null, CALM);
  const leadership = useLiveQuery<{manager: boolean}>(semester ? '/api/leadership/' + semester + '/access' : null, ONCE);
  const [theme, setTheme] = useTheme();
  const {installed, canPrompt, ios, install} = useInstall();
  const p = profile.data;
  const attended = attendance.data?.filter((a) => !a.revoked).length;

  return (
    <>
      <PageHeader title="Me" description="Your profile, this semester, and app settings." />
      {profile.error && (
        <p className="notice error" role="alert">
          {profile.error}
        </p>
      )}

      <section className="panel" aria-label="Profile">
        {!p ? (
          <div role="status" aria-label="Loading your profile" className="profile-loading">
            <Skeleton width={88} height={88} radius="50%" />
            <Skeleton width="45%" height={22} />
          </div>
        ) : editing ? (
          <>
            <h2>Edit profile</h2>
            <p className="muted small">
              Signed-in members can see your profile. Your emails, phone and Venmo or Zelle show only if you share them
              (Settings, Privacy).
            </p>
            <div className="profile-photo-edit">
              <Avatar member={p} size={72} version={photoVersion} />
              <PhotoControls
                hasPhoto={!!p.has_photo}
                onChange={() => {
                  setPhotoVersion((v) => v + 1);
                  profile.refresh();
                  announceProfileChange();
                }}
              />
            </div>
            <ProfileEditor
              profile={p}
              focusField={editing.field}
              onSaved={() => {
                stopEditing();
                profile.refresh();
                announceProfileChange();
              }}
              onCancel={stopEditing}
            />
          </>
        ) : (
          <ProfileView
            profile={{...p, display_name: p.display_name || 'Your profile', socials: p.socials ?? {}, self: true}}
            version={photoVersion}
            extraChips={leadership.data?.manager ? <span className="status">Leadership Officer</span> : null}
            actions={<Button onClick={() => setEditing({field: null})}>Edit profile</Button>}
            onAdd={(field) => setEditing({field})}
          />
        )}
      </section>

      {semester && (
        <section className="panel" aria-labelledby="me-semester">
          <h2 id="me-semester">{semesterName ?? 'This semester'}</h2>
          <ul className="me-list">
            {progress.data &&
              Object.entries(progress.data.categories).map(([name, s]) => (
                <li key={name}>
                  <span>{name}</span>
                  <span className="me-value">
                    {s.earned} / {s.required}
                    {s.remaining === 0 ? (
                      <span className="status success">
                        <Check size={13} />
                        Complete
                      </span>
                    ) : (
                      <PaceBadge pace={s.pace} />
                    )}
                  </span>
                </li>
              ))}
            {attended !== undefined && (
              <li>
                <span>Events attended</span>
                <span className="me-value">{attended}</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <nav className="panel quick-links" aria-label="My records">
        {semester && <GettingStartedLink semester={semester} />}
        {(member.responsibilities?.length ?? 0) > 0 && (
          <Link to="/me/responsibilities">
            <Users size={19} aria-hidden="true" />
            <span>
              <strong>Your responsibilities</strong>
              <span className="muted small">The members and tools your role covers</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        )}
        {!member.alumnus && (<Link to="/more">
          <BookOpen size={19} aria-hidden="true" />
          <span>
            <strong>Resources</strong>
            <span className="muted small">Documents, the bulletin, polls and notifications</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>)}
        <Link to="/members">
          <Contact size={19} aria-hidden="true" />
          <span>
            <strong>People</strong>
            <span className="muted small">Find members and see how to reach them</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        {!member.alumnus && (<>
        <Link to="/attendance">
          <ClipboardList size={19} aria-hidden="true" />
          <span>
            <strong>My attendance and point requests</strong>
            <span className="muted small">Request points and see every check-in</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/progress">
          <ShieldCheck size={19} aria-hidden="true" />
          <span>
            <strong>My progress</strong>
            <span className="muted small">Requirements, pace and Gladiator Dash</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/events">
          <CalendarDays size={19} aria-hidden="true" />
          <span>
            <strong>Events and absence requests</strong>
            <span className="muted small">What's coming up and excuses you've asked for</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        </>)}
      </nav>

      <WorkProfile open={member.alumnus} />

      {/* Settings are one line until opened (mobile-ux-plan item 11): Profile · Work · Settings · Account. */}
      <Fold
        title="Settings"
        className="me-settings"
        summary={['privacy', !member.alumnus && 'notifications', semester && 'calendar sync', 'install', 'appearance'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}
      >
      {p && (
        <div className="fold-part" role="group" aria-labelledby="me-privacy">
          <h2 id="me-privacy">Privacy</h2>
          <ContactSharing profile={p} onSaved={profile.refresh} />
        </div>
      )}
      {!member.alumnus && (
        <div className="fold-part">
          <NotificationPreferences />
          <PhoneNotifications />
        </div>
      )}
      {semester && (
        <div className="fold-part">
          <CalendarFeedSettings key={semester} semester={semester} />
        </div>
      )}
      <div className="fold-part" role="group" aria-labelledby="me-app">
        <h2 id="me-app">App</h2>
        <ul className="me-list">
          <li>
            <span>Install app</span>
            <span className="me-value">
              {installed ? (
                <span className="status success">
                  <Check size={13} />
                  Installed
                </span>
              ) : canPrompt ? (
                <Button onClick={() => void install()}>Install</Button>
              ) : (
                <span className="muted small">Not installed</span>
              )}
            </span>
          </li>
        </ul>
        <p className="muted small">
          {installed ? (
            "You're using the installed app."
          ) : canPrompt ? (
            'Adds One Army to your home screen. It opens full screen, like an app.'
          ) : ios ? (
            <IosInstallSteps />
          ) : (
            'Open this site on your phone to add it to your home screen.'
          )}
        </p>
        <h3 id="me-appearance">Appearance</h3>
        <div className="segmented" role="radiogroup" aria-labelledby="me-appearance">
          {THEMES.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              className={theme === value ? 'segment active' : 'segment'}
              onClick={() => setTheme(value)}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
      </Fold>

      <section className="panel" aria-labelledby="me-account">
        <h2 id="me-account">Account</h2>
        <p className="muted small">Your Google sign-in comes from the officer roster. Ask an officer if it's wrong.</p>
        <p className="muted small">
          Your profile (photo, name, status, bio, CC class, major, graduation, birthday, socials) is visible to signed-in members and alumni;
          your email, phone and Venmo or Zelle only if you share them under Settings, Privacy.
          Personal goals and goal photos are only visible to your group. Officers can see attendance and points.
        </p>
        <p className="small">
          <Link className="privacy-link" to="/privacy">Privacy</Link>: what the app stores, who sees it, and how long it's kept.
        </p>
        <Button variant="secondary" onClick={() => void signOut()}>
          <LogOut size={17} />
          Sign out
        </Button>
      </section>
    </>
  );
}
