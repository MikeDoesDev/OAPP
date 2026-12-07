import {useState, type FormEvent} from 'react';
import {ClipboardPlus, HandHelping} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, CardChip, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {useLiveQuery,ONCE} from '@/lib/useLiveQuery';
import type {MemberEvent} from '@/features/events/api';

export type PointRequest = {
  id: string;
  kind: 'EVENT' | 'OTHER';
  event_id: string | null;
  event_title: string | null;
  event_opens_at: string | null;
  category: string;
  points: number;
  activity_date: string | null;
  description: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'WITHDRAWN';
  submitted_at: string;
  decision_note: string | null;
  approved_points: number | null;
  witness_name: string | null;
  decided_by_name: string | null;
  has_photo: boolean;
};

const ZONE = 'America/Chicago';
const shortDate = (iso: string) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, month: 'short', day: 'numeric'}).format(new Date(iso));
const calendarDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
};
const todayCentral = () => new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(new Date());
const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000;

export const REQUEST_STATUS: Record<PointRequest['status'], {label: string; tone: Tone}> = {
  PENDING: {label: 'Pending review', tone: 'warning'},
  APPROVED: {label: 'Approved', tone: 'success'},
  DENIED: {label: 'Denied', tone: 'danger'},
  WITHDRAWN: {label: 'Withdrawn', tone: 'neutral'},
};

/** What a request is for, in one line. */
export function requestSubject(r: PointRequest): string {
  return r.kind === 'EVENT'
    ? `Missed check-in: ${r.event_title ?? 'event'}${r.event_opens_at ? ' · ' + shortDate(r.event_opens_at) : ''}`
    : `${r.category}${r.activity_date ? ' · ' + calendarDay(r.activity_date) : ''}`;
}

/** Progress-page panel: request credit QR check-in couldn't capture, and track those requests. */
export function PointRequestPanel({semester}: {semester: string}) {
  const mine = useLiveQuery<PointRequest[]>('/api/me/point-requests?semesterId=' + semester);
  const events = useLiveQuery<{events: MemberEvent[]}>('/api/me/events?semesterId=' + semester);
  const officers = useLiveQuery<Array<{id: string; display_name: string}>>('/api/me/point-requests/officers', ONCE);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'EVENT' | 'OTHER'>('EVENT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const requests = Array.isArray(mine.data) ? mine.data : [];
  const pendingFor = new Set(requests.filter(r => r.status === 'PENDING' && r.event_id).map(r => r.event_id));
  const now = Date.now();
  const missable = (Array.isArray(events.data?.events) ? events.data!.events : [])
    // Gladiator Dash and Blitz events earn no points: members ask on the GD card instead (the server refuses them here).
    .filter(e => (e.status === 'MISSED' || e.status === 'NOT_ATTENDED' || e.status === 'EXCUSED')
      && e.category !== 'Gladiator Dash' && e.category !== 'Sponsorship Blitz'
      && now - new Date(e.closes_at).getTime() <= FOURTEEN_DAYS && !pendingFor.has(e.id))
    .reverse();
  const officerList = Array.isArray(officers.data) ? officers.data : [];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const photo = f.get('photo');
    const file = photo instanceof File && photo.size > 0 ? photo : null;
    setBusy(true);
    setError('');
    try {
      const body = kind === 'EVENT'
        ? {semesterId: semester, kind, eventId: f.get('eventId'), description: f.get('description'), witnessId: f.get('witnessId') || null}
        : {semesterId: semester, kind, category: f.get('category'), points: Number(f.get('points')), activityDate: f.get('activityDate'),
            description: f.get('description'), witnessId: f.get('witnessId') || null};
      const created = await api.post<{id: string}>('/api/me/point-requests', body);
      let photoNote = '';
      if (file) {
        const upload = new FormData();
        upload.append('photo', file);
        try {
          await api.postForm('/api/me/point-requests/' + created.id + '/photo', upload);
        } catch (err) {
          photoNote = ` The photo wasn't added: ${(err as Error).message}`;
        }
      }
      form.reset();
      if (photoNote) toast.error('Request sent.' + photoNote);
      else toast.success('Request sent. An officer will review it.');
      setOpen(false);
      mine.refresh();
      events.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(id: string) {
    const yes = await confirm({title: 'Withdraw this request?', body: 'Officers will no longer review it. You can send a new request later.', confirmLabel: 'Withdraw'});
    if (!yes) return;
    try {
      await api.post('/api/me/point-requests/' + id + '/withdraw', {});
      toast.success('Withdrawn');
      mine.refresh();
    } catch (err) {
      setListError((err as Error).message);
    }
  }

  return (
    <section className="panel" aria-labelledby="point-requests">
      <div className="card-head">
        <CardChip id="point-requests" icon={HandHelping}>Missing points?</CardChip>
      </div>
      <p className="card-lede">Forgot to check in, or did something QR check-in can't capture? Ask an officer to review it.</p>
      <Button variant="outline" className="request-points" onClick={() => { setError(''); setOpen(true); }}><ClipboardPlus size={17} aria-hidden="true"/>Request points</Button>

      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Request points" description="For a check-in you missed, or something QR check-in can't capture. An officer reviews every request.">
        <form className="event-form" onSubmit={submit} aria-label="Request points">
          <div className="segmented wide" role="radiogroup" aria-label="What happened?">
            <button type="button" role="radio" aria-checked={kind === 'EVENT'} className={kind === 'EVENT' ? 'segment active' : 'segment'} onClick={() => setKind('EVENT')}>I didn't check in</button>
            <button type="button" role="radio" aria-checked={kind === 'OTHER'} className={kind === 'OTHER' ? 'segment active' : 'segment'} onClick={() => setKind('OTHER')}>Other activity</button>
          </div>
          {kind === 'EVENT' ? (
            missable.length === 0 ? (
              <p className="muted wide">No events from the last 14 days are missing your check-in.</p>
            ) : (
              <>
                <label className="wide">Which event did you attend?
                  <select name="eventId" required defaultValue="">
                    <option value="" disabled>Choose an event</option>
                    {missable.map(e => <option key={e.id} value={e.id}>{e.title} · {shortDate(e.opens_at)} ({e.points} {e.category})</option>)}
                  </select>
                </label>
                <p className="muted small wide">Gladiator Dash events: ask on the Gladiator Dash card in Progress.</p>
              </>
            )
          ) : (
            <>
              <label>Category
                <select name="category" required defaultValue="Service">
                  <option>Service</option><option>Brotherhood</option><option>Leadership</option>
                </select>
              </label>
              <label>Points requested<input name="points" type="number" min={1} max={10} step={1} defaultValue={1} required/></label>
              <label>Date of the activity<input name="activityDate" type="date" required max={todayCentral()}/></label>
            </>
          )}
          <label className="wide">What did you do?
            <textarea name="description" required maxLength={1000}
              placeholder={kind === 'EVENT' ? 'e.g. My phone died, so I couldn’t scan the QR code.' : 'e.g. Volunteered 3 hours at the food bank with Ben.'}/>
          </label>
          <label>Officer who can confirm (optional)
            <select name="witnessId" defaultValue="">
              <option value="">No one specific</option>
              {officerList.map(o => <option key={o.id} value={o.id}>{o.display_name}</option>)}
            </select>
          </label>
          <label>Proof photo (optional)
            <input name="photo" type="file" accept="image/jpeg,image/png"/>
            <span className="small muted">Only officers see it.</span>
          </label>
          <div className="wide">
            <Button disabled={busy || (kind === 'EVENT' && missable.length === 0)}>Send for review</Button>{' '}
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
          {error && <p className="notice error wide" role="alert">{error}</p>}
        </form>
        </Sheet>
      )}
      {(listError || mine.error) && <p className="notice error" role="alert">{listError || mine.error}</p>}

      {requests.length > 0 && (
        <>
          <h3 className="sr-only">My point requests</h3>
          <ul className="card-rows request-rows" aria-label="My point requests">
            {requests.map(r => (
              <li key={r.id} className="card-row">
                <span className={'row-icon ' + (REQUEST_STATUS[r.status].tone === 'neutral' ? 'quiet' : REQUEST_STATUS[r.status].tone)} aria-hidden="true">
                  <ClipboardPlus size={17}/>
                </span>
                <div className="row-body">
                  <div className="row-top">
                    <strong className="row-title">{requestSubject(r)}</strong>
                    <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge>
                  </div>
                  <p className="row-meta">
                    {r.status === 'APPROVED' ? `+${r.approved_points} ${r.category}` : `${r.points} ${r.category} requested`}
                    {r.witness_name ? ` · confirm with ${r.witness_name}` : ''}{r.has_photo ? ' · photo attached' : ''}
                  </p>
                  <p className="row-note">{r.description}</p>
                  {r.decision_note && <p className="row-note">{r.decided_by_name ?? 'Officer'}: {r.decision_note}</p>}
                  {r.status === 'PENDING' && <Button variant="ghost" onClick={() => void withdraw(r.id)}>Withdraw</Button>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
