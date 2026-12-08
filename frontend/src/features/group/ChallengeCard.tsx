import {useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {Plus} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {ChallengeReview} from '@/features/group/ChallengeReview';
import {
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

/** One challenge: its rules, your progress and entries, and the group standings. */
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
