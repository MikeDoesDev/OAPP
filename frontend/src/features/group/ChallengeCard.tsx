import {useRef, useState, type FormEvent} from 'react';
import {Check, Plus} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {ChallengeEntries} from '@/features/group/ChallengeEntries';
import {ChallengeReview} from '@/features/group/ChallengeReview';
import {Leaderboard} from '@/features/group/Leaderboard';
import {
  addToMyGroup,
  deadline,
  FORMAT_LABELS,
  markMine,
  PHOTO_TYPES,
  photoForm,
  type Challenge,
  type LogEntry,
  type Standing,
} from '@/features/group/challengeModel';
import {api} from '@/lib/api';
import {dateOnly, todayCentral} from '@/lib/format';
import {challengeAmount, formatAmount} from '@/lib/units';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/**
 * One challenge: what to do and until when, how your group is doing, one tap to mark it done (or to log an amount), and
 * the group standings. `inFold` leaves out the title and the card, for the list of past challenges that has its own.
 */
export function ChallengeCard({challenge: c, memberId, manager, onChange, inFold = false}: {
  challenge: Challenge; memberId?: string; manager: boolean; onChange: () => void; inFold?: boolean;
}) {
  const base = '/api/leadership/challenges/' + c.id;
  const started = c.status !== 'upcoming';
  const standings = useLiveQuery<Standing[]>(started ? base + '/standings' : null, CALM);
  const logs = useLiveQuery<LogEntry[]>(started && c.participating ? base + '/logs' : null, CALM);
  const [error, setError] = useState('');
  const [logging, setLogging] = useState(false);
  const saving = useRef(false);
  const toast = useToast();
  const groups = Array.isArray(standings.data) ? standings.data : [];
  const mine = groups.find((g) => g.mine);
  const everyone = c.format === 'completion';
  // Your own number from the standings when they have it, so it moves with your group's bar the moment you tap.
  const progress = Number(mine?.you ?? c.my_progress);
  const done = everyone && progress >= 1;
  const open = c.participating && c.status === 'active';

  /** Marks it done or takes it back. It shows at once, and goes back with a message if the server says no. */
  async function mark(on: boolean) {
    if (saving.current) return;
    saving.current = true;
    setError('');
    try {
      await standings.optimistic((rows) => markMine(rows, on), () => api.post(base + '/done', {on}));
    } catch (err) {
      setError(`That wasn't saved: ${(err as Error).message}`);
    } finally {
      saving.current = false;
      onChange();
      void logs.refresh();
    }
  }

  /** Logging shows at once too: the sheet closes and your group's bar moves before the server answers. */
  async function log(amount: number | null, form: FormData) {
    const photo = form.get('photo');
    const file = photo instanceof File && photo.size > 0 ? photo : null;
    let photoError = '';
    setLogging(false);
    setError('');
    try {
      await standings.optimistic((rows) => addToMyGroup(rows, amount ?? 1), async () => {
        const created = await api.post<{id: string}>(base + '/logs', {entryDate: form.get('entryDate'), amount, note: form.get('note') || null});
        if (!file) return;
        try {
          await api.postForm('/api/leadership/challenge-logs/' + created.id + '/photo', photoForm(file));
        } catch (err) {
          photoError = (err as Error).message;
        }
      });
      toast.success(`Logged ${challengeAmount(amount ?? 1, c)}.`);
      onChange();
      void logs.refresh();
      if (photoError) setError(`The photo wasn't added: ${photoError} You can add it from your group's entries.`);
    } catch (err) {
      setError(`That wasn't logged: ${(err as Error).message}`);
    }
  }

  function refresh() {
    onChange();
    void standings.refresh();
    void logs.refresh();
  }

  return (
    <article className={inFold ? 'challenge' : 'panel challenge'} aria-label={c.title}>
      {!inFold && <h3>{c.title}</h3>}
      <p className="muted small">
        {FORMAT_LABELS[c.format]}
        {!inFold && <> · <strong className="challenge-deadline">{deadline(c, todayCentral())}</strong></>}
      </p>
      <p className="challenge-rules">{c.instructions}</p>

      {mine && (
        <div className="challenge-mine">
          <p>
            {everyone
              ? <><strong>{mine.completed} of {mine.participants}</strong> done in your group</>
              : <><strong>{challengeAmount(Number(mine.total ?? 0), c)}</strong> from your group</>}
          </p>
          {everyone && <progress value={mine.completed} max={mine.participants} aria-label={'Your group on ' + c.title} />}
        </div>
      )}
      {c.participating && !everyone && started && c.target != null && (
        <div className="challenge-mine">
          <p>Your progress: {formatAmount(progress)} / {challengeAmount(Number(c.target), c)}</p>
          <progress value={Math.min(progress, Number(c.target))} max={Number(c.target)} aria-label={'Your progress on ' + c.title} />
        </div>
      )}
      {!c.participating && (
        <p className="muted small">You weren't in a group when this challenge was published. You'll be in the next one once you're in a group.</p>
      )}

      {c.participating && everyone && started && (
        <div className="challenge-done">
          {open && (
            <Button variant={done ? 'secondary' : 'primary'} aria-label={(done ? 'Undo: ' : 'Mark done: ') + c.title} onClick={() => void mark(!done)}>
              {!done && <Check size={18} aria-hidden="true" />}
              {done ? 'Undo' : 'Mark done'}
            </Button>
          )}
          <p role="status">
            {done ? <><Check size={18} aria-hidden="true" /> You're done</> : !open && <span className="muted">You didn't mark this one done.</span>}
          </p>
        </div>
      )}
      {open && !everyone && (
        <div className="button-row">
          <Button aria-label={'Log for ' + c.title} onClick={() => { setError(''); setLogging(true); }}>
            <Plus size={18} aria-hidden="true" />
            Log
          </Button>
        </div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {logging && <LogSheet challenge={c} onClose={() => setLogging(false)} onLog={(amount, form) => void log(amount, form)} />}

      {standings.error && <p className="notice error" role="alert">{standings.error}</p>}
      {standings.data && <Leaderboard challenge={c} standings={groups} />}
      {started && c.participating && <ChallengeEntries challenge={c} logs={logs} memberId={memberId} onChange={refresh} />}
      {manager && started && <ChallengeReview challenge={c} onChange={refresh} />}
    </article>
  );
}

/** What you did, and when. A daily habit logs a day; everything else logs an amount. */
function LogSheet({challenge: c, onClose, onLog}: {challenge: Challenge; onClose: () => void; onLog: (amount: number | null, form: FormData) => void}) {
  const daily = c.format === 'daily';
  const whole = c.format === 'rounds';
  const today = todayCentral();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onLog(daily ? null : Number(form.get('amount')), form);
  }

  return (
    <Sheet open onClose={onClose} title={c.title} description="Self-reported. Your group sees every entry.">
      <form className="event-form" onSubmit={submit}>
        <label>
          {daily ? 'Day completed' : 'Date'}
          <input name="entryDate" type="date" required min={dateOnly(c.starts_on)} max={today} defaultValue={today} />
        </label>
        {!daily && (
          <label>
            {c.unit ? `Amount (${c.unit})` : 'Amount'}
            <input name="amount" type="number" inputMode={whole ? 'numeric' : 'decimal'} required autoFocus
              min={whole ? 1 : 0.01} step={whole ? 1 : 0.01} max={c.format === 'distance' ? 1000 : 100000} />
          </label>
        )}
        <label className="wide">Note (optional)<input name="note" maxLength={500} /></label>
        <label className="wide">
          Photo (optional)
          <input name="photo" type="file" accept={PHOTO_TYPES} />
          <span className="small muted">JPEG or PNG up to 20 MB. Only your group can see it; location data is removed and large photos are resized.</span>
        </label>
        <Button>{daily ? 'Log this day' : 'Log'}</Button>
      </form>
    </Sheet>
  );
}
