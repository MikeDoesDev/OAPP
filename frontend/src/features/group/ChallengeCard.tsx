import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {Plus} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {ChallengeReview} from '@/features/group/ChallengeReview';
import {Leaderboard} from '@/features/group/Leaderboard';
import {challengeAmount, formatAmount} from '@/lib/units';
import {
  addToMyGroup,
  amountText,
  centralToday,
  FORMAT_LABELS,
  PHOTO_TYPES,
  photoForm,
  shortDate,
  type Challenge,
  type LogEntry,
  type Standing,
} from '@/features/group/challengeModel';

/** One challenge: the leaderboard, your progress with a Log button, the rules, and your group's entries. */
export function ChallengeCard({challenge: c, memberId, manager, onChange}: {
  challenge: Challenge; memberId?: string; manager: boolean; onChange: () => void;
}) {
  const standings = useLiveQuery<Standing[]>('/api/leadership/challenges/' + c.id + '/standings', CALM);
  const logs = useLiveQuery<LogEntry[]>(c.participating ? '/api/leadership/challenges/' + c.id + '/logs' : null, CALM);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [logging, setLogging] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const groups = Array.isArray(standings.data) ? standings.data : [];
  const target = Number(c.target);
  // Your own number from the leaderboard when it has it, so it moves with your group's bar the moment you log.
  const progress = Number(groups.find((g) => g.mine)?.you ?? c.my_progress);
  const done = c.format === 'completion' && progress >= 1;
  const canLog = c.participating && c.status === 'active';
  const addsUp = c.format === 'count' || c.format === 'rounds' || c.format === 'distance';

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

  /**
   * Logging shows at once: the sheet closes and your group's bar moves before the server answers. If the server says
   * no, the bar goes back and a message says why.
   */
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = addsUp ? Number(f.get('amount')) : 1;
    const photo = f.get('photo');
    const file = photo instanceof File && photo.size > 0 ? photo : null;
    let photoError = '';
    setLogging(false);
    setError('');
    try {
      await standings.optimistic((rows) => addToMyGroup(rows, amount), async () => {
        const created = await api.post<{id: string}>('/api/leadership/challenges/' + c.id + '/logs', {
          entryDate: f.get('entryDate'),
          amount: addsUp ? amount : null,
          note: f.get('note') || null,
        });
        if (file) {
          try {
            await api.postForm('/api/leadership/challenge-logs/' + created.id + '/photo', photoForm(file));
          } catch (err) {
            photoError = (err as Error).message;
          }
        }
      });
      toast.success(c.format === 'completion' ? 'Marked complete.' : `Logged ${challengeAmount(amount, c)}.`);
      onChange();
      logs.refresh();
      if (photoError) setError(`The photo wasn't added: ${photoError} You can add it from your group's entries.`);
    } catch (err) {
      setError(`That wasn't logged: ${(err as Error).message}`);
    }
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
            {FORMAT_LABELS[c.format]} · {shortDate(c.starts_on)} – {shortDate(c.ends_on)}
            {c.format !== 'completion' && ` · Target ${challengeAmount(target, c)} per person`}
          </p>
        </div>
      </div>

      {standings.error && <p className="notice error" role="alert">{standings.error}</p>}
      {standings.data && <Leaderboard challenge={c} standings={groups}/>}

      {c.participating ? (
        <div>
          <p>
            <strong>Your progress:</strong> {c.format === 'completion'
              ? (done ? 'Completed' : 'Not completed yet')
              : `${formatAmount(progress)} / ${challengeAmount(target, c)}`}
          </p>
          <progress value={Math.min(progress, target)} max={target} aria-label={'Your progress on ' + c.title}/>
        </div>
      ) : (
        <p className="muted small">You weren't in a group when this challenge was published, so it isn't scored for you.</p>
      )}

      {canLog && (
        <div className="button-row">
          <Button disabled={done} aria-label={done ? undefined : (c.format === 'completion' ? 'Mark complete: ' : 'Log for ') + c.title}
            onClick={() => { setError(''); setLogging(true); }}>
            <Plus size={18} aria-hidden="true"/>
            {c.format === 'completion' ? (done ? 'Completed' : 'Mark complete') : 'Log'}
          </Button>
        </div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      <p className="challenge-rules">{c.instructions}</p>
      {logging && (
        <Sheet open onClose={() => setLogging(false)} title={c.title} description="Self-reported. Your group sees every entry.">
        <form className="event-form" onSubmit={submit}>
          <label>
            {c.format === 'daily' ? 'Day completed' : 'Date'}
            <input name="entryDate" type="date" required min={c.starts_on} max={centralToday()} defaultValue={centralToday()}/>
          </label>
          {addsUp && (
            <label>{c.unit ? `Amount (${c.unit})` : 'Amount'}
              <input name="amount" type="number" inputMode={c.format === 'distance' ? 'decimal' : 'numeric'} required autoFocus
                min={c.format === 'distance' ? 0.01 : 1} max={c.format === 'distance' ? 1000 : 100000} step={c.format === 'distance' ? 0.01 : 1}/>
            </label>
          )}
          <label className="wide">Note (optional)<input name="note" maxLength={500}/></label>
          <label className="wide">Photo (optional)
            <input name="photo" type="file" accept={PHOTO_TYPES}/>
            <span className="small muted">JPEG or PNG up to 20 MB. Only your group can see it; location data is removed and large photos are resized.</span>
          </label>
          <Button disabled={done}>
            {c.format === 'completion' ? 'Mark complete' : c.format === 'daily' ? 'Log this day' : 'Log'}
          </Button>
        </form>
        </Sheet>
      )}

      {c.participating && (
        <details>
          <summary>Your group's entries ({logs.data?.filter(l => !l.voided_at).length ?? 0})</summary>
          {logs.error && <p className="notice error" role="alert">{logs.error}</p>}
          {logs.data?.length === 0 && <p className="muted">No entries yet.</p>}
          <ul className="entry-log">
            {logs.data?.map(l => (
              <li key={l.id} className={l.voided_at ? 'removed' : undefined}>
                <strong>{l.display_name}</strong> · {shortDate(l.entry_date)} · {amountText(c, l.amount)}
                {l.note && <div>{l.note}</div>}
                {l.voided_at && <div className="small muted">Removed by {l.voided_by_name}: {l.void_reason}</div>}
                {l.photo_id && (
                  <div className="entry-photo">
                    <img src={'/api/leadership/challenge-photos/' + l.photo_id} loading="lazy"
                      alt={`${l.display_name}'s photo for ${shortDate(l.entry_date)}`}/>
                    {l.member_id === memberId && (
                      <Button variant="quiet" disabled={busy} onClick={async () => {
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
                  <Button variant="quiet" disabled={busy} onClick={async () => {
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
