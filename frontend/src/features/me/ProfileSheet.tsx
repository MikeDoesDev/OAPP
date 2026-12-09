import {useCallback, useEffect, useRef, useState} from 'react';
import {Check} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field, Segmented} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {forgetPayout, payoutLabel, savePayout, type PayoutMethod} from '@/features/finance/api';
import {PayoutFields} from '@/features/finance/PayoutFields';
import {ACCENTS, accentStyle} from '@/features/me/accents';
import {ContactSharing} from '@/features/me/ContactSharing';
import {PhotoControls} from '@/features/me/PhotoControls';
import {Avatar, BIO_MAX_WORDS, ccLabel, countWords, MONTHS, NAME_MAX, PRONOUNS_MAX, SOCIALS, STATUS_MAX, type MemberProfile, type Sharing} from '@/features/me/Profile';
import {ProfileView} from '@/features/me/ProfileView';
import {bodyOf, checkPart, draftOf, isFinished, partLabel, previewOf, samePart, withPart, type Draft, type Part, type StatusChoice} from '@/features/me/profileDraft';

const twoDigitNow = new Date().getFullYear() % 100;
const CC_YEARS = Array.from({length: 13}, (_, i) => twoDigitNow - 6 + i);
const GRAD_YEARS = Array.from({length: 10}, (_, i) => new Date().getFullYear() - 1 + i);
const NOTHING: Sharing = {email: false, phone: false, payout: false};
const PARTS: Part[] = ['preferredName', 'pronouns', 'status', 'accent', 'ccYear', 'major', 'graduation', 'birthday', 'bio',
  ...SOCIALS.map((s) => `social-${s.key}` as Part), 'personalEmail', 'schoolWorkEmail', 'phone'];

/** The control each part (and each name the getting-started checklist uses) focuses. */
const CONTROL: Record<string, string> = {
  preferredName: 'preferredName', displayName: 'preferredName', pronouns: 'pronouns', status: 'statusText', ccYear: 'ccYear',
  major: 'major', graduation: 'gradMonth', birthday: 'birthdayMonth', bio: 'bio', phone: 'phone', personalEmail: 'personalEmail',
  schoolWorkEmail: 'schoolWorkEmail', socials: 'social-instagram',
  name: 'preferredName', cc_year: 'ccYear', grad_month: 'gradMonth', grad_year: 'gradYear',
  ...Object.fromEntries(SOCIALS.map((s) => [`social-${s.key}`, `social-${s.key}`])),
};

type SaveState = {kind: 'idle'} | {kind: 'saving'} | {kind: 'saved' | 'failed'; part: Part};

/**
 * Edit profile (T26): one sheet with the profile as members see it at the top, then Basics, About, Socials and
 * Contact sharing. Each part saves on its own as soon as it's finished (a choice when it's made, text when you leave
 * the field), with a quiet "Saved" line at the bottom. A part the server refuses goes back to what was saved, with
 * the reason under it.
 */
export function ProfileSheet({profile: p, focusField, photoVersion, onPhotoChange, onSaved, onClose}: {
  profile: MemberProfile;
  focusField?: string | null;
  photoVersion: number;
  onPhotoChange: () => void;
  /** After each save: re-read the profile. */
  onSaved: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(p));
  const latest = useRef(draft);
  const saved = useRef(draftOf(p));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [errors, setErrors] = useState<Partial<Record<Part, string>>>({});
  const [state, setState] = useState<SaveState>({kind: 'idle'});
  const [sharing, setSharing] = useState<Sharing>(p.sharing ?? NOTHING);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const control = form.current?.elements.namedItem(CONTROL[focusField ?? ''] ?? 'preferredName');
    if (control instanceof HTMLElement) {
      control.focus();
      control.scrollIntoView({block: 'center'});
    }
  }, [focusField]);

  const fail = (part: Part, message: string | null) => setErrors((all) => ({...all, [part]: message ?? undefined}));

  function edit(patch: Partial<Draft>): Draft {
    latest.current = {...latest.current, ...patch};
    setDraft(latest.current);
    return latest.current;
  }

  /** Saves one part on top of what was saved, after any save still on its way. */
  function save(part: Part, from: Draft = latest.current) {
    if (samePart(part, saved.current, from)) return fail(part, null);
    const problem = checkPart(part, from);
    fail(part, problem);
    if (problem) return;
    setState({kind: 'saving'});
    queue.current = queue.current.then(async () => {
      const next = withPart(part, saved.current, from);
      try {
        await api.post('/api/me/profile', bodyOf(next));
        saved.current = next;
        setState({kind: 'saved', part});
        onSaved();
      } catch (e) {
        edit(withPart(part, latest.current, saved.current));
        fail(part, `${(e as Error).message} It's back to what was saved.`);
        setState({kind: 'failed', part});
      }
    });
  }

  /** Saves what's left (text still in a field), or keeps the sheet open on the first part that can't be saved. */
  function close() {
    const changed = PARTS.filter((part) => !samePart(part, saved.current, latest.current));
    const problems = changed.map((part) => [part, checkPart(part, latest.current)] as const).filter(([, problem]) => problem);
    if (problems.length > 0) {
      setErrors((all) => ({...all, ...Object.fromEntries(problems)}));
      const control = form.current?.elements.namedItem(CONTROL[problems[0][0]]);
      if (control instanceof HTMLElement) control.focus();
      return;
    }
    changed.forEach((part) => save(part));
    onClose();
  }

  const onSharing = useCallback((next: Sharing) => setSharing(next), []);
  const text = (part: Part, field: keyof Omit<Draft, 'socials'>) => ({
    name: field,
    value: draft[field],
    onChange: (e: {target: {value: string}}) => {
      edit({[field]: e.target.value});
      if (errors[part]) fail(part, null);
    },
    onBlur: () => save(part),
  });
  const choice = (part: Part, field: keyof Omit<Draft, 'socials'>) => ({
    name: field,
    value: draft[field],
    onChange: (e: {target: {value: string}}) => {
      const next = edit({[field]: e.target.value});
      if (isFinished(part, next)) save(part, next);
    },
  });
  const words = countWords(draft.bio);

  return (
    <Sheet open onClose={close} title="Edit profile" description="Changes save as you go. Members see your profile as it looks here.">
      <p className="profile-preview-label" id="profile-preview">How members see you</p>
      <section className="profile-preview" aria-labelledby="profile-preview">
        <ProfileView profile={previewOf(p, draft, sharing, p.payout ?? null)} version={photoVersion}/>
      </section>

      <form ref={form} className="profile-form" aria-label="Edit profile" noValidate onSubmit={(e) => e.preventDefault()}>
        <fieldset className="profile-section">
          <legend>Basics</legend>
          <div className="profile-photo-edit">
            <Avatar member={p} size={72} version={photoVersion}/>
            <PhotoControls hasPhoto={!!p.has_photo} onChange={onPhotoChange}/>
          </div>
          <Field label="Display name" optional error={errors.preferredName} hint="The name members see. Leave it blank to use the name on the roster.">
            <input {...text('preferredName', 'preferredName')} maxLength={NAME_MAX} autoComplete="nickname" placeholder={p.roster_name ?? undefined}/>
          </Field>
          <Field label="Pronouns" optional error={errors.pronouns} hint={`For example she/her, he/him or they/them. Up to ${PRONOUNS_MAX} characters.`}>
            <input {...text('pronouns', 'pronouns')} maxLength={PRONOUNS_MAX} autoCapitalize="off"/>
          </Field>
          <div className="field">
            <span className="field-label">Status <span className="field-optional">(optional)</span></span>
            <Segmented<StatusChoice>
              label="Status"
              value={draft.statusKind}
              onChange={(kind) => {
                const next = edit({statusKind: kind});
                if (isFinished('status', next)) save('status', next);
              }}
              options={[{value: 'NONE', label: 'None'}, {value: 'ACTIVE', label: 'Active'}, {value: 'AWAY', label: 'Away'}, {value: 'CUSTOM', label: 'Custom'}]}
            />
          </div>
          {draft.statusKind === 'CUSTOM' && (
            <Field label="Your status" error={errors.status} hint={`${Array.from(draft.statusText).length} of ${STATUS_MAX} characters`}>
              <input
                {...text('status', 'statusText')}
                onChange={(e) => {
                  edit({statusText: e.target.value.replace(/[\r\n]+/g, ' ')});
                  if (errors.status) fail('status', null);
                }}
                maxLength={STATUS_MAX}
                placeholder="e.g. Studying for finals"
              />
            </Field>
          )}
          <fieldset className="accent-picker">
            <legend>Color</legend>
            {ACCENTS.map((accent) => {
              const checked = (draft.accent || ACCENTS[0].key) === accent.key;
              return (
                <label key={accent.key} className="accent-option accented" style={accentStyle(accent.key)}>
                  <input type="radio" name="accent" value={accent.key} checked={checked}
                    onChange={() => save('accent', edit({accent: accent.key}))}/>
                  <span className="accent-swatch" aria-hidden="true">{checked && <Check size={16} aria-hidden="true"/>}</span>
                  {accent.label}
                </label>
              );
            })}
          </fieldset>
          <div className="form-pair">
            <Field label="CC class" optional>
              <select {...choice('ccYear', 'ccYear')}>
                <option value="">Not set</option>
                {CC_YEARS.map((y) => <option key={y} value={y}>{ccLabel(y)}</option>)}
              </select>
            </Field>
            <Field label="Major" optional error={errors.major}>
              <input {...text('major', 'major')} maxLength={80} placeholder="e.g. Kinesiology"/>
            </Field>
            <Field label="Graduation month" optional error={errors.graduation}>
              <select {...choice('graduation', 'gradMonth')}>
                <option value="">Not set</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
            <Field label="Graduation year" optional>
              <select {...choice('graduation', 'gradYear')}>
                <option value="">Not set</option>
                {GRAD_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </Field>
            <Field label="Birthday month" optional error={errors.birthday}>
              <select {...choice('birthday', 'birthdayMonth')}>
                <option value="">Not set</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
            <Field label="Birthday day" optional>
              <select {...choice('birthday', 'birthdayDay')}>
                <option value="">Not set</option>
                {Array.from({length: 31}, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
          </div>
        </fieldset>

        <fieldset className="profile-section">
          <legend>About</legend>
          <Field label="About me" optional error={errors.bio} hint={<span aria-live="polite" className={words > BIO_MAX_WORDS ? 'over-limit' : undefined}>{words} of {BIO_MAX_WORDS} words</span>}>
            <textarea {...text('bio', 'bio')} rows={4} placeholder="Where you're from, what you study, what you're into."/>
          </Field>
        </fieldset>

        <fieldset className="profile-section">
          <legend>Socials</legend>
          <p className="muted small">Add your username for any you want members to see.</p>
          <div className="form-pair">
            {SOCIALS.map((s) => {
              const part = `social-${s.key}` as Part;
              return (
                <Field key={s.key} label={s.label} optional error={errors[part]}>
                  <input
                    name={part}
                    value={draft.socials[s.key]}
                    onChange={(e) => {
                      edit({socials: {...latest.current.socials, [s.key]: e.target.value}});
                      if (errors[part]) fail(part, null);
                    }}
                    onBlur={() => save(part)}
                    maxLength={61}
                    placeholder={s.prefix + 'username'}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </Field>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="profile-section">
          <legend>Contact sharing</legend>
          <div className="field">
            <span className="field-label">Google sign-in</span>
            <p className="readonly-value">{p.email}</p>
            <p className="field-hint">How you sign in. It comes from the officer roster and doesn't change here.</p>
          </div>
          <div className="form-pair">
            <Field label="Personal email" optional error={errors.personalEmail} hint="Only you, unless you share it.">
              <input {...text('personalEmail', 'personalEmail')} type="email" inputMode="email" maxLength={254} autoComplete="email"/>
            </Field>
            <Field label="School/work email" optional error={errors.schoolWorkEmail} hint="Only you, unless you share it.">
              <input {...text('schoolWorkEmail', 'schoolWorkEmail')} type="email" inputMode="email" maxLength={254}/>
            </Field>
            <Field label="Phone" optional error={errors.phone} hint="Only you, unless you share it.">
              <input {...text('phone', 'phone')} type="tel" inputMode="tel" maxLength={25} placeholder="(979) 555-0100"/>
            </Field>
          </div>
          <PayoutSetting payout={p.payout ?? null} onSaved={onSaved}/>
          <div className="field" role="group" aria-labelledby="profile-sharing">
            <span className="field-label" id="profile-sharing">What members see</span>
            <ContactSharing profile={p} onSaved={onSaved} onChange={onSharing}/>
          </div>
        </fieldset>
      </form>

      <div className="profile-sheet-bar">
        <p className="save-state" role="status">
          {state.kind === 'saving' ? 'Saving…'
            : state.kind === 'saved' ? <><Check size={14} aria-hidden="true"/> {partLabel(state.part)} saved</>
            : state.kind === 'failed' ? `${partLabel(state.part)} not saved`
            : 'Changes save as you go.'}
        </p>
        <Button type="button" onClick={close}>Done</Button>
      </div>
    </Sheet>
  );
}

/**
 * The saved Venmo or Zelle, which members can see only if it's shared. Members and alumni can add, change or remove
 * it here (before, only a reimbursement request could save one, so alumni couldn't).
 */
function PayoutSetting({payout, onSaved}: {payout: MemberProfile['payout']; onSaved: () => void}) {
  const [editing, setEditing] = useState(false);
  const [method, setMethod] = useState<PayoutMethod>(payout?.method ?? 'VENMO');
  const [handle, setHandle] = useState(payout?.handle ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      setEditing(false);
      toast.success(done);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="field">
        <span className="field-label">Venmo or Zelle <span className="field-optional">(optional)</span></span>
        <p className="readonly-value">{payout ? payoutLabel(payout.method, payout.handle) : 'None saved'}</p>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="profile-actions">
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>{payout ? 'Change' : 'Add Venmo or Zelle'}</Button>
          {payout && <Button type="button" variant="quiet" disabled={busy} onClick={() => void run(forgetPayout, 'Venmo or Zelle removed')}>Remove</Button>}
        </div>
      </div>
    );
  }
  return (
    <div className="field payout-edit">
      <PayoutFields method={method} handle={handle} onMethod={setMethod} onHandle={setHandle}/>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <Button type="button" variant="secondary" disabled={busy || !handle.trim()} onClick={() => void run(() => savePayout(method, handle.trim()), 'Venmo or Zelle saved')}>
          {busy ? 'Saving…' : 'Save Venmo or Zelle'}
        </Button>
        <Button type="button" variant="quiet" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </div>
  );
}
