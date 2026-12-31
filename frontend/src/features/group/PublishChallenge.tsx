import {useState, type FormEvent} from 'react';
import {Megaphone} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field, Segmented} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {challengeWeeks, FORMAT_LABELS, type Scoring} from '@/features/group/challengeModel';
import {api} from '@/lib/api';
import {todayCentral} from '@/lib/format';
import {refreshLiveQueries} from '@/lib/useLiveQuery';

type Kind = 'completion' | 'count';
type Draft = {format: Kind; title: string; instructions: string; unit: string; scoring: Scoring};

const KINDS: Array<{value: Kind; label: string; hint: string}> = [
  {value: 'completion', label: FORMAT_LABELS.completion, hint: 'Each member marks it done with one tap. Groups are ranked by the share of their members who did it.'},
  {value: 'count', label: FORMAT_LABELS.count, hint: "Members log amounts, and each group's are added up."},
];
const RANKINGS: Array<{value: Scoring; label: string}> = [
  {value: 'TOTAL', label: 'Total'},
  {value: 'PER_MEMBER', label: 'Per member'},
];
const EMPTY: Draft = {format: 'completion', title: '', instructions: '', unit: '', scoring: 'TOTAL'};
const TEMPLATES: Array<{label: string} & Omit<Draft, 'scoring'>> = [
  {label: 'Murph', format: 'completion', title: 'Murph', unit: '',
    instructions: '1 mile run, 100 pull-ups, 200 push-ups, 300 squats, 1 mile run. Split the reps however you like and scale what you need to.'},
  {label: 'Home-cooked meal', format: 'completion', title: 'Cook a meal at home', unit: '',
    instructions: 'Cook a real meal at home this week. Sharing it with a brother is even better.'},
  {label: 'Pounds lifted', format: 'count', title: 'Pounds lifted', unit: 'lb',
    instructions: 'After each session, log the total you lifted: weight × reps, added up.'},
  {label: 'Miles run', format: 'count', title: 'Miles run', unit: 'miles', instructions: 'Log every run or walk this week, in miles.'},
];

const people = (n: number) => (n === 1 ? '1 active member' : `${n} active members`);

/** Leadership Officer form for the weekly challenge: one of two kinds, from Tuesday to Monday night unless changed. */
export function PublishChallenge({semester, disabled, turnout}: {
  semester: string; disabled: boolean; turnout: {included: number; waiting: number} | null;
}) {
  const [draft, setDraft] = useState(EMPTY);
  const [week, setWeek] = useState(() => challengeWeeks(todayCentral()).suggested);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const today = todayCentral();
  const weeks = challengeWeeks(today);
  const change = (update: Partial<Draft>) => setDraft((d) => ({...d, ...update}));
  const total = draft.format === 'count';

  async function publish(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/leadership/' + semester + '/challenges', {
        title: draft.title,
        instructions: draft.instructions,
        format: draft.format,
        unit: total ? draft.unit.trim() || null : null,
        scoring: total ? draft.scoring : null,
        startsOn: week.start,
        endsOn: week.end,
      });
      toast.success('Challenge published to every group.');
      setDraft(EMPTY);
      setOpen(false);
      void refreshLiveQueries(); // the challenge shows below at once
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="publish-heading">
      <div className="section-heading">
        <h2 id="publish-heading">Publish a challenge</h2>
        <Button disabled={disabled} onClick={() => { setError(''); setWeek(weeks.suggested); setOpen(true); }}>
          <Megaphone size={17} aria-hidden="true" />
          Publish a challenge
        </Button>
      </div>
      <p className="muted small">
        {disabled
          ? 'Create a group and assign members before publishing.'
          : 'Whoever is in a group when you publish takes part. Anyone placed later joins the next one.'}
      </p>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Publish a challenge" description="It goes to every group.">
          <form className="event-form" onSubmit={publish}>
            <div className="wide publish-choice">
              <Segmented label="Kind of challenge" value={draft.format} options={KINDS} onChange={(format) => change({format})} />
              <span className="small muted">{KINDS.find((k) => k.value === draft.format)!.hint}</span>
            </div>
            <div className="wide chip-row" role="group" aria-label="Start from an example">
              {TEMPLATES.filter((t) => t.format === draft.format).map(({label, ...template}) => (
                <button key={label} type="button" className="chip" onClick={() => change(template)}>{label}</button>
              ))}
            </div>
            <Field className="wide" label="Title">
              <input value={draft.title} onChange={(e) => change({title: e.target.value})} required maxLength={160} />
            </Field>
            <Field className="wide" label="What to do">
              <textarea value={draft.instructions} onChange={(e) => change({instructions: e.target.value})} required maxLength={2000} rows={3} />
            </Field>
            {total && (
              <>
                <Field label="Unit" optional hint="Short, like lb or miles. 12 characters at most.">
                  <input value={draft.unit} onChange={(e) => change({unit: e.target.value})} maxLength={12} />
                </Field>
                <div className="publish-choice">
                  <span className="publish-choice-label" aria-hidden="true">Rank groups by</span>
                  <Segmented label="Rank groups by" value={draft.scoring} options={RANKINGS} onChange={(scoring) => change({scoring})} />
                  <span className="small muted">
                    {draft.scoring === 'TOTAL'
                      ? 'Everything each group logs, added up.'
                      : "Each group's total divided by its members, so groups of different sizes compete fairly."}
                  </span>
                </div>
              </>
            )}
            <div className="wide chip-row" role="group" aria-label="Quick dates">
              {([['This week', weeks.current], ['Next week', weeks.next]] as const).map(([label, w]) => {
                const chosen = week.start === w.start && week.end === w.end;
                return (
                  <button key={label} type="button" className={'chip' + (chosen ? ' active' : '')} aria-pressed={chosen} onClick={() => setWeek(w)}>
                    {label}
                  </button>
                );
              })}
            </div>
            <Field label="Starts">
              <input type="date" required value={week.start} onChange={(e) => setWeek({...week, start: e.target.value})} />
            </Field>
            <Field label="Ends" hint="Open until midnight Central that night.">
              <input type="date" required min={week.start > today ? week.start : today} value={week.end} onChange={(e) => setWeek({...week, end: e.target.value})} />
            </Field>
            <p className="notice wide">
              Place members in groups first, then publish.
              {turnout && ` ${people(turnout.included)} will take part.`}
              {turnout && turnout.waiting > 0 && ` ${people(turnout.waiting)} not in a group yet will wait for the next challenge.`}
            </p>
            {error && <p className="notice error wide" role="alert">{error}</p>}
            <footer className="modal-foot wide">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button disabled={busy || disabled}>{busy ? 'Publishing…' : 'Publish challenge'}</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </section>
  );
}
