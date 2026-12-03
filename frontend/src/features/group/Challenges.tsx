import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {calendarDay} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {Megaphone, Plus} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState} from '@/components/kit';
import {Button} from '@/components/ui/button';

export type ChallengeFormat = 'completion' | 'daily' | 'count' | 'rounds' | 'distance';

export type Challenge = {
  id: string;
  title: string;
  instructions: string;
  format: ChallengeFormat;
  unit: string;
  target: number;
  starts_on: string;
  ends_on: string;
  status: 'active' | 'upcoming' | 'past';
  participating: boolean;
  my_progress: number;
};

type LogEntry = {
  id: string;
  member_id: string;
  display_name: string;
  entry_date: string;
  amount: number;
  note: string | null;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
  voided_by_name: string | null;
  group_name?: string;
  photo_id?: string | null;
};

const PHOTO_TYPES = 'image/jpeg,image/png';

function photoForm(file: File): FormData {
  const form = new FormData();
  form.append('photo', file);
  return form;
}

type Standing = {name: string; participants: number; completed: number; score: number};

export const FORMAT_LABELS: Record<ChallengeFormat, string> = {
  completion: 'One-time completion',
  daily: 'Daily habit',
  count: 'Count',
  rounds: 'Completed rounds',
  distance: 'Distance',
};

/** Today's date in Central Time as YYYY-MM-DD, matching how the server checks entry dates. */
export function centralToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Chicago'}).format(now);
}

/** A challenge or entry date (a plain date, possibly sent as a server timestamp) as "Nov 9". */
function shortDate(day: string): string {
  return calendarDay(day);
}

function amountText(format: ChallengeFormat, amount: number, unit: string): string {
  if (format === 'completion') return 'Completed';
  if (format === 'daily') return 'Done for the day';
  return `${Number(amount)} ${unit}`;
}

/** Public challenge list: active first, then upcoming, then past. */
export function ChallengeBoard({semester, memberId, manager}: {semester: string; memberId?: string; manager: boolean}) {
  const challenges = useLiveQuery<Challenge[]>('/api/leadership/' + semester + '/challenges');
  const [showPast, setShowPast] = useState(false);
  const all = Array.isArray(challenges.data) ? challenges.data : [];
  const active = all.filter(c => c.status === 'active');
  const upcoming = all.filter(c => c.status === 'upcoming');
  const past = all.filter(c => c.status === 'past');

  return (
    <section className="panel" aria-labelledby="challenges-heading">
      <h2 id="challenges-heading">Weekly challenges</h2>
      <p className="muted">
        Self-reported. Each group's score is its members' average progress toward the target, capped at 100% per
        person. Groups are fixed when a challenge is published. Challenge scores never change attendance points.
      </p>
      {challenges.error && <p className="notice error" role="alert">{challenges.error}</p>}
      {challenges.data && all.length === 0 && (
        <EmptyState icon={Megaphone} title="No challenges published yet">
          Leadership Officers publish a new challenge for every group, usually each week. It will show up here.
        </EmptyState>
      )}
      {active.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
      {upcoming.length > 0 && <h3>Coming up</h3>}
      {upcoming.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
      {past.length > 0 && (
        <details onToggle={e => setShowPast((e.target as HTMLDetailsElement).open)}>
          <summary>Past challenges ({past.length})</summary>
          {/* Mounted only when opened, so collapsed past challenges don't keep fetching standings. */}
          {showPast && past.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
        </details>
      )}
    </section>
  );
}

function ChallengeCard({challenge: c, memberId, manager, onChange}: {
  challenge: Challenge; memberId?: string; manager: boolean; onChange: () => void;
}) {
  const standings = useLiveQuery<Standing[]>('/api/leadership/challenges/' + c.id + '/standings');
  const logs = useLiveQuery<LogEntry[]>(c.participating ? '/api/leadership/challenges/' + c.id + '/logs' : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [logging, setLogging] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const target = Number(c.target);
  const progress = Number(c.my_progress);
  const canLog = c.participating && c.status === 'active';

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
      onChange();
      standings.refresh();
      logs.refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const amount = f.get('amount');
    const photo = f.get('photo');
    const file = photo instanceof File && photo.size > 0 ? photo : null;
    let photoError = '';
    const ok = await run(async () => {
      const created = await api.post<{id: string}>('/api/leadership/challenges/' + c.id + '/logs', {
        entryDate: f.get('entryDate'),
        amount: amount === null ? null : Number(amount),
        note: f.get('note') || null,
      });
      if (file) {
        try {
          await api.postForm('/api/leadership/challenge-logs/' + created.id + '/photo', photoForm(file));
        } catch (err) {
          photoError = (err as Error).message;
        }
      }
    }, 'Entry saved.');
    if (ok) {
      form.reset();
      setLogging(false);
    }
    if (photoError) setError(`The photo wasn't added: ${photoError} You can add it from your group's entries.`);
  }

  async function addPhoto(logId: string, file: File | undefined) {
    if (!file) return;
    await run(() => api.postForm('/api/leadership/challenge-logs/' + logId + '/photo', photoForm(file)), 'Photo added.');
  }

  return (
    <article className="panel challenge" aria-label={c.title}>
      <div className="section-heading">
        <div>
          <h3>{c.title}</h3>
          <p className="muted small">
            {FORMAT_LABELS[c.format]} · {shortDate(c.starts_on)} – {shortDate(c.ends_on)} · Target {Number(c.target)} {c.unit} per person
          </p>
        </div>
      </div>
      <p className="challenge-rules">{c.instructions}</p>

      {c.participating ? (
        <div>
          <p>
            <strong>Your progress:</strong> {c.format === 'completion'
              ? (progress >= 1 ? 'Completed' : 'Not completed yet')
              : `${progress} / ${target} ${c.unit}`}
          </p>
          <progress value={Math.min(progress, target)} max={target} aria-label={'Your progress on ' + c.title}/>
        </div>
      ) : (
        <p className="muted small">You weren't in a group when this challenge was published, so it isn't scored for you.</p>
      )}

      {canLog && (
        <div className="button-row">
          <Button disabled={c.format === 'completion' && progress >= 1} onClick={() => { setError(''); setLogging(true); }}>
            <Plus size={18} aria-hidden="true"/>
            {c.format === 'completion' ? (progress >= 1 ? 'Completed' : 'Mark complete') : 'Log an entry'}
          </Button>
        </div>
      )}
      {logging && (
        <Sheet open onClose={() => setLogging(false)} title={c.title} description="Self-reported. Your group sees every entry.">
        <form className="event-form" onSubmit={submit}>
          <label>
            {c.format === 'daily' ? 'Day completed' : 'Date'}
            <input name="entryDate" type="date" required min={c.starts_on} max={centralToday()} defaultValue={centralToday()}/>
          </label>
          {(c.format === 'count' || c.format === 'rounds') && (
            <label>{c.format === 'rounds' ? 'Rounds completed' : `Number of ${c.unit}`}
              <input name="amount" type="number" min={1} max={10000} step={1} required/>
            </label>
          )}
          {c.format === 'distance' && (
            <label>Distance ({c.unit})
              <input name="amount" type="number" min={0.01} max={1000} step={0.01} required/>
            </label>
          )}
          <label className="wide">Note (optional)<input name="note" maxLength={500}/></label>
          <label className="wide">Photo (optional)
            <input name="photo" type="file" accept={PHOTO_TYPES}/>
            <span className="small muted">JPEG or PNG up to 20 MB. Only your group can see it; location data is removed and large photos are resized.</span>
          </label>
          <Button disabled={busy || (c.format === 'completion' && progress >= 1)}>
            {busy ? 'Saving…' : c.format === 'completion' ? 'Mark complete' : c.format === 'daily' ? 'Log this day' : 'Add entry'}
          </Button>
        </form>
        </Sheet>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}

      <h4>Group standings</h4>
      {standings.error && <p className="notice error" role="alert">{standings.error}</p>}
      {/* A plain ranked list: standings are scores, not something to open (mobile-ux-plan item 5). */}
      {standings.data && (Array.isArray(standings.data) ? standings.data : []).length === 0 && <p className="muted small">No groups were in this challenge.</p>}
      <ol className="standings" aria-label={'Group standings for ' + c.title}>
        {(Array.isArray(standings.data) ? standings.data : []).map(s => (
          <li key={s.name}>
            <span className="standing-name">{s.name}</span>
            <span className="standing-score">{Number(s.score)}%</span>
            <span className="muted small standing-detail">{s.completed} of {s.participants} reached the target</span>
          </li>
        ))}
      </ol>

      {c.participating && (
        <details>
          <summary>Your group's entries ({logs.data?.filter(l => !l.voided_at).length ?? 0})</summary>
          {logs.error && <p className="notice error" role="alert">{logs.error}</p>}
          {logs.data?.length === 0 && <p className="muted">No entries yet.</p>}
          <ul className="entry-log">
            {logs.data?.map(l => (
              <li key={l.id} className={l.voided_at ? 'removed' : undefined}>
                <strong>{l.display_name}</strong> · {shortDate(l.entry_date)} · {amountText(c.format, l.amount, c.unit)}
                {l.note && <div>{l.note}</div>}
                {l.voided_at && <div className="small muted">Removed by {l.voided_by_name}: {l.void_reason}</div>}
                {l.photo_id && (
                  <div className="entry-photo">
                    <img src={'/api/leadership/challenge-photos/' + l.photo_id} loading="lazy"
                      alt={`${l.display_name}'s photo for ${shortDate(l.entry_date)}`}/>
                    {l.member_id === memberId && (
                      <Button variant="ghost" disabled={busy} onClick={async () => {
                        if (await confirm({title: 'Delete this photo?', body: 'Your entry stays and still counts.', confirmLabel: 'Delete photo', tone: 'danger'})) {
                          void run(() => api.post('/api/leadership/challenge-photos/' + l.photo_id + '/delete', {}), 'Photo deleted.');
                        }
                      }}>Delete photo</Button>
                    )}
                  </div>
                )}
                {!l.voided_at && !l.photo_id && l.member_id === memberId && c.status === 'active' && (
                  <label className="small">Add a photo
                    <input type="file" accept={PHOTO_TYPES} disabled={busy}
                      onChange={e => { void addPhoto(l.id, e.target.files?.[0]); e.target.value = ''; }}/>
                  </label>
                )}
                {!l.voided_at && l.member_id === memberId && c.status === 'active' && (
                  <Button variant="ghost" disabled={busy} onClick={async () => {
                    if (await confirm({title: 'Remove this entry?', body: 'It stops counting, and it still shows as removed in your group history.', confirmLabel: 'Remove', tone: 'danger'})) {
                      void run(() => api.post('/api/leadership/challenge-logs/' + l.id + '/remove', {reason: null}), 'Entry removed.');
                    }
                  }}>Remove</Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {manager && <ChallengeReview challenge={c} onChange={() => { onChange(); standings.refresh(); logs.refresh(); }}/>}
    </article>
  );
}

/** Leadership Officer review of every entry in a challenge. Shows challenge entries only, never personal goals. */
function ChallengeReview({challenge: c, onChange}: {challenge: Challenge; onChange: () => void}) {
  const [open, setOpen] = useState(false);
  const review = useLiveQuery<LogEntry[]>(open ? '/api/leadership/challenges/' + c.id + '/review' : null);
  const [removing, setRemoving] = useState<LogEntry | null>(null);
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirmRemoval(e: FormEvent) {
    e.preventDefault();
    if (!removing) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/leadership/challenge-logs/' + removing.id + '/remove', {reason});
      setRemoving(null);
      setReason('');
      toast.success('Entry removed.');
      review.refresh();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Review entries (Leadership Officer)</summary>
      {(error || review.error) && <p className="notice error" role="alert">{error || review.error}</p>}
      {review.data?.length === 0 && <p className="muted">No entries yet.</p>}
      {review.data && review.data.length > 0 && (
        <DataTable
          label={'Entries for ' + c.title}
          rows={review.data}
          rowKey={l => l.id}
          columns={[
            {header: 'Member', primary: true, cell: l => <>{l.display_name}{l.note && <div className="small muted">{l.note}</div>}</>},
            {header: 'Group', cell: l => l.group_name},
            {header: 'Date', cell: l => shortDate(l.entry_date)},
            {header: 'Entry', cell: l => amountText(c.format, l.amount, c.unit)},
            {header: 'Status', cell: l => l.voided_at ? <span><Badge tone="warning">Removed</Badge> <span className="small muted">{l.void_reason}</span></span> : <Badge tone="success">Counted</Badge>},
            {header: 'Actions', actions: true, cell: l => !l.voided_at ? (
              <Button variant="outline" disabled={busy} onClick={() => { setRemoving(l); setReason(''); setError(''); }}>Remove</Button>
            ) : null},
          ]}
        />
      )}
      {removing && (
        <Sheet open onClose={() => setRemoving(null)} title={`Remove ${removing.display_name}'s entry from ${shortDate(removing.entry_date)}`}
          description="The entry stops counting but stays visible to their group with your reason.">
          <form className="form-stack" onSubmit={confirmRemoval}>
            <div className="field">
              <label htmlFor={'remove-reason-' + c.id}>Reason</label>
              <textarea id={'remove-reason-' + c.id} required maxLength={500} rows={3} value={reason} onChange={e => setReason(e.target.value)}/>
            </div>
            {error && <p className="notice error" role="alert">{error}</p>}
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button disabled={busy} className="button-danger">Confirm removal</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </details>
  );
}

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
        unit: format === 'completion' || format === 'daily' ? null : values.unit,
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
          <label>{format === 'distance' ? 'Distance unit' : 'What is counted'}
            <input value={values.unit} onChange={set('unit')} required maxLength={40}
              placeholder={format === 'distance' ? 'miles' : format === 'rounds' ? 'rounds' : 'kind acts'}/>
          </label>
        )}
        {format !== 'completion' && (
          <label>{format === 'daily' ? 'Days required' : 'Target per member'}
            <input type="number" value={values.target} onChange={set('target')} required
              min={format === 'distance' ? 0.01 : 1} step={format === 'distance' ? 0.01 : 1} max={100000}/>
          </label>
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
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={busy || disabled}>{busy ? 'Publishing…' : 'Publish challenge'}</Button>
        </footer>
      </form>
      </Sheet>
      )}
    </section>
  );
}
