import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {eventPaths, type MemberEvent} from '@/features/events/api';
import {submitGdRequest, type GdKind, type NewGdRequest} from '@/features/gd/api';
import {shortDate, todayCentral} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

const TITLES: Record<GdKind, string> = {CALL: 'Log a call', BLITZ: 'Sponsorship Blitz', ACTIVITY: 'Qualifying activity'};
const DESCRIPTIONS: Record<GdKind, string> = {
  CALL: 'One call per request. A Gladiator Dash reviewer approves it and your calls go up by one.',
  BLITZ: 'Tell the reviewers about your run. They mark the Blitz done once they approve.',
  ACTIVITY: 'Checked in at the event? It already counts. Ask here for a missed check-in or an event not on the calendar.',
};
const OTHER = 'other';
const CHECKED_IN: string[] = ['ATTENDED', 'LATE', 'CREDIT_REMOVED'];

/** The three Gladiator Dash request forms (spec Phase 3). Limits match the server: GdRequests.submit. */
export function GdRequestSheet({kind, semester, onClose, onSent}: {kind: GdKind; semester: string; onClose: () => void; onSent: () => void}) {
  const toast = useToast();
  const events = useLiveQuery<{events: MemberEvent[]}>(kind === 'CALL' ? null : eventPaths.list(semester), CALM);
  const [choice, setChoice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayCentral();
  const now = Date.now();
  const type = kind === 'BLITZ' ? 'Sponsorship Blitz' : 'Gladiator Dash';
  // Started, not cancelled; for activities, not already checked in (that counts already) or removed by a reviewer.
  const choices = (events.data?.events ?? []).filter(
    (e) => e.category === type && new Date(e.opens_at).getTime() <= now && e.status !== 'CANCELLED'
      && (kind === 'BLITZ' || !CHECKED_IN.includes(e.status)),
  );
  const tooShort = kind === 'BLITZ' && notes.trim().length < 150;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (name: string) => ((f.get(name) as string | null) ?? '').trim() || null;
    const picked = choice && choice !== OTHER ? choice : null;
    const body: NewGdRequest =
      kind === 'CALL'
        ? {semesterId: semester, kind, contactName: text('contactName'), company: text('company'), happenedOn: text('happenedOn'), details: text('details')}
        : kind === 'BLITZ'
          ? {semesterId: semester, kind, happenedOn: text('happenedOn'), eventId: picked, otherName: picked ? null : text('otherName'), details: notes.trim()}
          : {semesterId: semester, kind, eventId: picked, otherName: picked ? null : text('otherName'), happenedOn: picked ? null : text('happenedOn')};
    setBusy(true);
    setError('');
    try {
      await submitGdRequest(body);
      toast.success('Request sent. A Gladiator Dash reviewer will look at it.');
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={TITLES[kind]} description={DESCRIPTIONS[kind]}>
      <form className="form-stack" onSubmit={submit}>
        {kind === 'CALL' && (
          <>
            <Field label="Who did you call?">
              <input name="contactName" required maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Company" optional>
              <input name="company" maxLength={120} autoComplete="off" />
            </Field>
            <Field label="When">
              <input name="happenedOn" type="date" required max={today} />
            </Field>
            <Field label="How did it go?" hint="20 to 1000 characters.">
              <textarea name="details" required minLength={20} maxLength={1000} rows={4} />
            </Field>
          </>
        )}
        {kind === 'BLITZ' && (
          <>
            <Field label="When did you go?">
              <input name="happenedOn" type="date" required max={today} />
            </Field>
            <Field label="Which run?">
              <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
                <option value="" disabled>Choose a run</option>
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>{e.title}</option>
                ))}
                <option value={OTHER}>Other run or companies</option>
              </select>
            </Field>
            {choice === OTHER && (
              <Field label="Run or companies">
                <input name="otherName" required maxLength={120} />
              </Field>
            )}
            <Field label="Notes on the run" hint={`${notes.length} / 2000 · at least 150`}>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} required minLength={150} maxLength={2000} rows={6} />
            </Field>
          </>
        )}
        {kind === 'ACTIVITY' && (
          <>
            <Field label="Which event?">
              <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
                <option value="" disabled>Choose an event</option>
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>{e.title} · {shortDate(e.opens_at)}</option>
                ))}
                <option value={OTHER}>Not on the calendar</option>
              </select>
            </Field>
            {choice === OTHER && (
              <>
                <Field label="Event name">
                  <input name="otherName" required maxLength={120} />
                </Field>
                <Field label="Date">
                  <input name="happenedOn" type="date" required max={today} />
                </Field>
              </>
            )}
          </>
        )}
        {events.error && <ErrorMessage message={events.error} />}
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || tooShort}>{busy ? 'Sending…' : 'Send request'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
