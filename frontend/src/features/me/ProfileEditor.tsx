import {useEffect, useRef, useState, type FormEvent} from 'react';
import {useToast} from '@/components/feedback';
import {Field, Segmented} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {BIO_MAX_WORDS, ccLabel, countWords, formatPhone, MONTHS, NAME_MAX, SOCIALS, STATUS_MAX, type MemberProfile, type Socials, type StatusKind} from '@/features/me/Profile';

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
