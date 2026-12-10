import {useState, type FormEvent} from 'react';
import {ClipboardPlus, HandHelping} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, CardChip, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';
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

/**
 * Whether a member can still ask for an event's points: they didn't get credit, it ended in the last 14 days, it earns
 * points (not calendar-only, Gladiator Dash or Blitz) and nothing is already waiting. The server checks the same
 * (PointRequestService.submit).
 */
export function canRequestPoints(e: MemberEvent, pending: ReadonlySet<string> = new Set(), now = Date.now()): boolean {
  return (e.status === 'MISSED' || e.status === 'NOT_ATTENDED' || e.status === 'EXCUSED')
    && e.kind !== 'CALENDAR'
    && e.category !== 'Gladiator Dash' && e.category !== 'Sponsorship Blitz'
    && now - new Date(e.closes_at).getTime() <= FOURTEEN_DAYS
    && !pending.has(e.id);
}

/** The events a member has a point request waiting on. */
export function pendingEventIds(requests: PointRequest[] | null | undefined): Set<string> {
  return new Set((Array.isArray(requests) ? requests : []).filter((r) => r.status === 'PENDING' && r.event_id).map((r) => r.event_id!));
}

export const myPointRequestsPath = (semester: string) => '/api/me/point-requests?semesterId=' + semester;

/** Progress-page panel: request credit QR check-in couldn't capture, and track those requests. */
/**
 * The request form, in a sheet. With `event` it asks for that event's points only (opened from the event's card or
 * page); without, the member picks a recent event or describes another activity. `description` pre-fills what
 * happened, for the member to check and send.
 */
export function PointRequestSheet({semester, event, description, onClose, onSent}: {
  semester: string;
  event?: MemberEvent;
  description?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const mine = useLiveQuery<PointRequest[]>(event ? null : myPointRequestsPath(semester), CALM);
  const events = useLiveQuery<{events: MemberEvent[]}>(event ? null : '/api/me/events?semesterId=' + semester, CALM);
  const officers = useLiveQuery<Array<{id: string; display_name: string}>>('/api/me/point-requests/officers', ONCE);
  const [kind, setKind] = useState<'EVENT' | 'OTHER'>('EVENT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const pending = pendingEventIds(mine.data);
  const now = Date.now();
  const missable = (Array.isArray(events.data?.events) ? events.data!.events : []).filter((e) => canRequestPoints(e, pending, now)).reverse();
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
      const body = (event ? 'EVENT' : kind) === 'EVENT'
        ? {semesterId: semester, kind: 'EVENT', eventId: event?.id ?? f.get('eventId'), description: f.get('description'), witnessId: f.get('witnessId') || null}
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
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={event ? 'Request points for this event' : 'Request points'}
      description={event ? "Missed the check-in? Tell an officer you were there. They review every request." : "For a check-in you missed, or something QR check-in can't capture. An officer reviews every request."}
    >
        <form className="event-form" onSubmit={submit} aria-label="Request points">
          {event ? (
            <div className="wide request-for">
              <p className="request-for-label">For</p>
              <p className="request-for-event">
                <strong>{event.title}</strong>
                <span className="muted small"> · {shortDate(event.opens_at)} · {event.points} {event.category} {event.points === 1 ? 'point' : 'points'}</span>
              </p>
            </div>
          ) : (
            <>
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
                  <p className="muted small wide">Gladiator Dash events: ask from Gladiator Dash on Progress.</p>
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
            </>
          )}
          <label className="wide">What did you do?
            <textarea name="description" required maxLength={1000} defaultValue={description}
              placeholder={event || kind === 'EVENT' ? 'e.g. My phone died, so I couldn’t scan the QR code.' : 'e.g. Volunteered 3 hours at the food bank with Ben.'}/>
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
            <Button disabled={busy || (!event && kind === 'EVENT' && missable.length === 0)}>Send for review</Button>{' '}
            <Button type="button" variant="quiet" onClick={onClose}>Cancel</Button>
          </div>
          {error && <p className="notice error wide" role="alert">{error}</p>}
        </form>
    </Sheet>
  );
}

export function PointRequestPanel({semester}: {semester: string}) {
  const mine = useLiveQuery<PointRequest[]>(myPointRequestsPath(semester), CALM);
  const [open, setOpen] = useState(false);
  const [listError, setListError] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const requests = Array.isArray(mine.data) ? mine.data : [];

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
      <Button variant="secondary" className="request-points" onClick={() => setOpen(true)}><ClipboardPlus size={17} aria-hidden="true"/>Request points</Button>

      {open && (
        <PointRequestSheet
          semester={semester}
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            mine.refresh();
          }}
        />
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
                  {r.status === 'PENDING' && <Button variant="quiet" onClick={() => void withdraw(r.id)}>Withdraw</Button>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
