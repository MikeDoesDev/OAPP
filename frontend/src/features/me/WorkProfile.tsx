import {useState, type FormEvent} from 'react';
import {useToast} from '@/components/feedback';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Field, Fold, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {shortDate} from '@/lib/format';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

type Work = {
  employer: string | null;
  job_title: string | null;
  industry: string | null;
  metro_id: string | null;
  contact_email: string | null;
  contact_email_visible: boolean;
  mentoring: boolean;
  career_questions: boolean;
  confirmed_at: string;
};
type WorkResponse = {work: Work | null; industries: string[]; metros: Array<{id: string; name: string; state: string}>};

/**
 * Where you work and how people can reach you (docs/decisions.md D6b-D6c). Members and alumni see it in the
 * directory; the work city puts alumni on the map. Saving confirms it's current.
 */
export function WorkProfile({open = false}: {open?: boolean}) {
  const live = useLiveQuery<WorkResponse>('/api/me/work', ONCE);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Defensive: anything but the expected shape is treated as "nothing saved yet".
  const data = live.data && typeof live.data === 'object' && !Array.isArray(live.data) ? live.data : live.data ? {work: null, industries: [], metros: []} : undefined;
  const w = data?.work ?? null;
  const industries = Array.isArray(data?.industries) ? data.industries : [];
  const metros = Array.isArray(data?.metros) ? data.metros : [];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim() || null;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/work', {
        employer: text('employer'),
        jobTitle: text('jobTitle'),
        industry: text('industry'),
        metroId: text('metroId'),
        contactEmail: text('contactEmail'),
        contactEmailVisible: f.get('contactEmailVisible') === 'on',
        mentoring: f.get('mentoring') === 'on',
        careerQuestions: f.get('careerQuestions') === 'on',
      });
      toast.success('Work details saved');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const metro = metros.find((m) => m.id === w?.metro_id);
  const summary = w && (w.job_title || w.employer || metro)
    ? [[w.job_title, w.employer].filter(Boolean).join(', '), metro ? `${metro.name}, ${metro.state}` : ''].filter(Boolean).join(' · ')
    : 'Not filled in yet';
  return (
    <Fold title="Work and how to reach you" summary={summary} defaultOpen={open}>
      <p className="muted small">
        Members and alumni see this in the directory. Your work city puts you on the alumni map once you graduate. Leave anything blank.
        {w?.confirmed_at ? ` Last confirmed ${shortDate(w.confirmed_at)}.` : ''}
      </p>
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={3} label="Loading work details" />}
      {data && (
        <form className="form-stack work-form" onSubmit={submit} aria-label="Work and contact">
          <Field label="Employer" optional>
            <input name="employer" maxLength={120} defaultValue={w?.employer ?? ''} autoComplete="organization" />
          </Field>
          <Field label="Job title" optional>
            <input name="jobTitle" maxLength={120} defaultValue={w?.job_title ?? ''} autoComplete="organization-title" />
          </Field>
          <Field label="Industry" optional>
            <select name="industry" defaultValue={w?.industry ?? ''}>
              <option value="">Not set</option>
              {industries.map((i) => <option key={i}>{i}</option>)}
            </select>
          </Field>
          <Field label="Work city" optional hint="A US metro area, never a home address. Remote or outside the US: leave it blank.">
            <select name="metroId" defaultValue={w?.metro_id ?? ''}>
              <option value="">Not set</option>
              {metros.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.state}</option>)}
            </select>
          </Field>
          <Field label="Contact email" optional hint="Separate from the email you sign in with.">
            <input name="contactEmail" type="email" maxLength={254} defaultValue={w?.contact_email ?? ''} autoComplete="email" />
          </Field>
          <label className="checkbox-label">
            <input type="checkbox" name="contactEmailVisible" defaultChecked={w ? w.contact_email_visible : true} />
            Show my contact email to members and alumni
          </label>
          <label className="checkbox-label">
            <input type="checkbox" name="mentoring" defaultChecked={!!w?.mentoring} />
            Open to mentoring
          </label>
          <label className="checkbox-label">
            <input type="checkbox" name="careerQuestions" defaultChecked={!!w?.career_questions} />
            Open to career questions
          </label>
          {error && <ErrorMessage message={error} />}
          <Button disabled={busy}>Save work details</Button>
        </form>
      )}
    </Fold>
  );
}
