import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {Megaphone} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Segmented} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {centralToday, FORMAT_LABELS, type ChallengeFormat, type Scoring} from '@/features/group/challengeModel';

const RANKINGS: Array<{value: Scoring; label: string}> = [
  {value: 'TOTAL', label: 'Total'},
  {value: 'PER_MEMBER', label: 'Per member'},
];

type Preset = {label: string; title: string; format: ChallengeFormat; unit: string; target: number; instructions: string};

const PRESETS: Preset[] = [
  {
    label: 'Nickels and dimes', title: 'Nickels and dimes', format: 'rounds', unit: 'rounds', target: 20,
    instructions: 'Every minute, on the minute: 10 pushups and 5 pullups. Log each set of rounds you complete. ' +
      'Permitted modifications: knee pushups, band-assisted or inverted-row pullups.',
  },
  {
    label: 'No phone first 30 minutes', title: 'No phone for the first 30 minutes', format: 'daily', unit: 'days', target: 5,
    instructions: 'No phone for the first 30 minutes after you wake up. Log each day you do it.',
  },
  {
    label: 'Kind acts', title: 'Five kind acts', format: 'count', unit: 'kind acts', target: 5,
    instructions: 'Do something kind for someone else. Log each act.',
  },
];

const WEEKS: Array<[string, number]> = [['This week', 0], ['Next week', 1], ['Two weeks', 2]];

/**
 * A challenge week, Monday to Sunday, as ["YYYY-MM-DD", "YYYY-MM-DD"]. offset 0 is the current week starting today (a
 * challenge can't start in the past), 1 is next Monday to Sunday, 2 is today through the Sunday after next.
 */
export function weekRange(today: string, offset: number): [string, string] {
  const d = new Date(today + 'T12:00:00Z');
  const toSunday = (7 - d.getUTCDay()) % 7;
  const day = (n: number) => new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);
  if (offset === 1) return [day(toSunday + 1), day(toSunday + 7)];
  return [today, day(toSunday + (offset === 2 ? 7 : 0))];
}

/** Leadership Officer form for publishing a challenge, with reusable formats and presets. */
export function PublishChallenge({semester, disabled}: {semester: string; disabled: boolean}) {
  const [format, setFormat] = useState<ChallengeFormat>('rounds');
  const [scoring, setScoring] = useState<Scoring>('TOTAL');
  const [values, setValues] = useState({title: '', instructions: '', unit: 'rounds', target: '20'});
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const today = centralToday();
  const [dates, setDates] = useState(() => {
    const [start, end] = weekRange(today, 0);
    return {start, end};
  });

  function applyPreset(p: Preset) {
    setFormat(p.format);
    setValues({title: p.title, instructions: p.instructions, unit: p.unit, target: String(p.target)});
  }

  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api.post('/api/leadership/' + semester + '/challenges', {
        title: values.title,
        instructions: values.instructions,
        format,
        // Completion challenges are scored by how many finish; the server keeps them on the capped average.
        scoring: format === 'completion' ? null : scoring,
        unit: format === 'completion' || format === 'daily' ? null : values.unit.trim() || null,
        target: format === 'completion' ? 1 : Number(values.target),
        startsOn: f.get('start'),
        endsOn: f.get('end'),
      });
      toast.success('Challenge published to every group.');
      setValues({title: '', instructions: '', unit: format === 'rounds' ? 'rounds' : '', target: ''});
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const set = (key: keyof typeof values) => (e: {target: {value: string}}) => setValues(v => ({...v, [key]: e.target.value}));

  return (
    <section className="panel" aria-labelledby="publish-heading">
      <div className="section-heading">
        <h2 id="publish-heading">Publish a challenge</h2>
        <Button disabled={disabled} onClick={() => { setError(''); setOpen(true); }}>
          <Megaphone size={17} aria-hidden="true"/>
          Publish a challenge
        </Button>
      </div>
      <p className="muted small">
        {disabled ? 'Create a group and assign members before publishing.' : "Every group gets the challenge. Each member's current group is saved when you publish."}
      </p>
      {open && (
      <Sheet open onClose={() => setOpen(false)} title="Publish a challenge" description="Start from a template or write your own.">
      <div className="chip-row preset-row" role="group" aria-label="Start from a template">
        {PRESETS.map(p => <button key={p.label} type="button" className="chip" onClick={() => applyPreset(p)}>{p.label}</button>)}
      </div>
      <form className="event-form" onSubmit={publish}>
        <label className="wide">Title<input value={values.title} onChange={set('title')} required maxLength={160}/></label>
        <label>Format
          <select value={format} onChange={e => setFormat(e.target.value as ChallengeFormat)}>
            {(Object.keys(FORMAT_LABELS) as ChallengeFormat[]).map(k => <option key={k} value={k}>{FORMAT_LABELS[k]}</option>)}
          </select>
        </label>
        {(format === 'count' || format === 'rounds' || format === 'distance') && (
          <label>Unit (optional)
            <input value={values.unit} onChange={set('unit')} maxLength={12} aria-describedby="publish-unit-hint"
              placeholder={format === 'distance' ? 'miles' : 'lb'}/>
            <span id="publish-unit-hint" className="small muted">Short, like lb, push-ups or miles. 12 characters at most.</span>
          </label>
        )}
        {format !== 'completion' && (
          <label>{format === 'daily' ? 'Days required' : 'Target per member'}
            <input type="number" value={values.target} onChange={set('target')} required
              min={format === 'distance' ? 0.01 : 1} step={format === 'distance' ? 0.01 : 1} max={100000}/>
          </label>
        )}
        {format !== 'completion' && (
          <div className="wide publish-ranking">
            <span className="publish-ranking-label" aria-hidden="true">Rank groups by</span>
            <Segmented label="Rank groups by" value={scoring} options={RANKINGS} onChange={setScoring}/>
            <span className="small muted">
              {scoring === 'TOTAL'
                ? 'Everything each group logs, added up. Both numbers always show.'
                : "Each group's total divided by its members when you publish, so groups of different sizes compete fairly."}
            </span>
          </div>
        )}
        <label className="wide">Rules and permitted modifications
          <textarea value={values.instructions} onChange={set('instructions')} required maxLength={2000}/>
        </label>
        <div className="wide chip-row" role="group" aria-label="Quick dates">
          {WEEKS.map(([label, offset]) => {
            const [s, e] = weekRange(today, offset);
            return (
              <button key={label} type="button" className={'chip' + (dates.start === s && dates.end === e ? ' active' : '')}
                aria-pressed={dates.start === s && dates.end === e} onClick={() => setDates({start: s, end: e})}>
                {label}
              </button>
            );
          })}
        </div>
        <label>Starts<input name="start" type="date" required value={dates.start} onChange={e => setDates(d => ({...d, start: e.target.value}))}/></label>
        <label>Ends<input name="end" type="date" required min={dates.start || today} value={dates.end} onChange={e => setDates(d => ({...d, end: e.target.value}))}/></label>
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
