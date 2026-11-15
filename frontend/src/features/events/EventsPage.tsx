import {useState, type FormEvent} from 'react';
import {CalendarDays, ClipboardList, Flame, MapPin, QrCode} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {Link} from '@/lib/router';

export type EventStatus = 'ATTENDED' | 'CREDIT_REMOVED' | 'OPEN' | 'UPCOMING' | 'MISSED' | 'EXCUSED' | 'NOT_ATTENDED' | 'CANCELLED';
type AbsenceStatus = 'PENDING' | 'APPROVED' | 'DENIED';

export type MemberEvent = {
  id: string;
  title: string;
  category: string;
  points: number;
  opens_at: string;
  closes_at: string;
  mandatory: boolean;
  location: string | null;
  status: EventStatus;
  awarded_points: number | null;
  absence_status: AbsenceStatus | null;
  absence_note: string | null;
  can_request_absence: boolean;
};

type Summary = {
  mandatoryHeld: number;
  mandatoryAttended: number;
  excused: number;
  unexcused: number;
  streak: number;
  ratePercent: number | null;
  lastTen: EventStatus[];
};

type EventsResponse = {events: MemberEvent[]; summary: Summary};

type AbsenceRequest = {
  id: string;
  title: string;
  opens_at: string;
  reason: string;
  status: AbsenceStatus | 'WITHDRAWN';
  submitted_at: string;
  decision_note: string | null;
  decided_by_name: string | null;
};

const ZONE = 'America/Chicago';
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(new Date(iso));
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, hour: 'numeric', minute: '2-digit'}).format(new Date(iso));
const part = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, ...opts}).format(new Date(iso));
const longDay = (iso: string) => part(iso, {weekday: 'long', month: 'long', day: 'numeric'});
const shortDate = (iso: string) => part(iso, {month: 'short', day: 'numeric'});

const STATUS: Record<EventStatus, {label: string; tone: string}> = {
  ATTENDED: {label: 'Attended', tone: 'success'},
  CREDIT_REMOVED: {label: 'Credit removed', tone: 'warning'},
  OPEN: {label: 'Check-in open', tone: 'open'},
  UPCOMING: {label: '', tone: ''},
  MISSED: {label: 'Missed', tone: 'danger'},
  EXCUSED: {label: 'Excused', tone: 'excused'},
  NOT_ATTENDED: {label: "Didn't attend", tone: ''},
  CANCELLED: {label: 'Cancelled', tone: ''},
};

type PastFilter = 'all' | 'attended' | 'missed' | 'mandatory';

/** Member Events page: attendance record, happening now, upcoming and past events, and absence requests. */
export function EventsPage({semester}: {semester: string}) {
  const live = useLiveQuery<EventsResponse>('/api/me/events?semesterId=' + semester);
  const requests = useLiveQuery<AbsenceRequest[]>('/api/me/absences?semesterId=' + semester);
  const [filter, setFilter] = useState<PastFilter>('all');
  const events = live.data?.events ?? [];
  const now = events.filter(e => e.status === 'OPEN');
  const upcoming = events.filter(e => e.status === 'UPCOMING');
  const past = events
    .filter(e => e.status !== 'OPEN' && e.status !== 'UPCOMING')
    .reverse()
    .filter(e => filter === 'all'
      || (filter === 'attended' && e.status === 'ATTENDED')
      || (filter === 'missed' && e.status === 'MISSED')
      || (filter === 'mandatory' && e.mandatory));
  const refresh = () => { live.refresh(); requests.refresh(); };

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Events</h1>
          <p className="muted">What's coming up, and how you did at past events.</p>
        </div>
        <Button variant="outline" asChild><Link to="/attendance"><ClipboardList size={17}/>My attendance</Link></Button>
      </div>
      {live.error && <p className="notice error" role="alert">{live.error}</p>}
      {!live.data && !live.error && <p role="status">Loading events…</p>}

      {live.data?.summary && live.data.summary.mandatoryHeld > 0 && <AttendanceCard summary={live.data.summary}/>}

      {now.length > 0 && (
        <section className="panel" aria-labelledby="events-now">
          <h2 id="events-now">Happening now</h2>
          <p className="muted small"><QrCode size={15} aria-hidden="true"/> Scan the QR code at the event to check in.</p>
          <EventList events={now} onChange={refresh}/>
        </section>
      )}

      <section className="panel" aria-labelledby="events-upcoming">
        <h2 id="events-upcoming">Upcoming</h2>
        {live.data && upcoming.length === 0 && <p className="muted">No upcoming events have been posted yet.</p>}
        {groupByDay(upcoming).map(([day, list]) => (
          <div key={day} className="event-day">
            <h3 className="event-day-heading">{longDay(list[0].opens_at)}</h3>
            <EventList events={list} onChange={refresh}/>
          </div>
        ))}
      </section>

      <section className="panel" aria-labelledby="events-past">
        <h2 id="events-past">Past</h2>
        <div className="chip-row" role="group" aria-label="Filter past events">
          {(['all', 'attended', 'missed', 'mandatory'] as PastFilter[]).map(f => (
            <button key={f} type="button" className={filter === f ? 'chip active' : 'chip'} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        {live.data && past.length === 0 && <p className="muted">No past events match.</p>}
        <EventList events={past} onChange={refresh}/>
      </section>

      <AbsenceRequests requests={Array.isArray(requests.data) ? requests.data : null} error={requests.error} onChange={refresh}/>
    </>
  );
}

const SEGMENT_LABEL: Partial<Record<EventStatus, string>> = {ATTENDED: 'attended', EXCUSED: 'excused', MISSED: 'missed', CREDIT_REMOVED: 'credit removed'};

function AttendanceCard({summary: s}: {summary: Summary}) {
  const lastTen = s.lastTen ?? [];
  return (
    <section className="panel attendance-card" aria-labelledby="attendance-record">
      <h2 id="attendance-record" className="small-heading">Mandatory attendance</h2>
      <div className="attendance-stats">
        <div>
          <p className="stat-number"><Flame size={26} aria-hidden="true" className="flame"/>{s.streak}</p>
          <p className="muted small">{s.streak === 1 ? 'event' : 'events'} in a row</p>
        </div>
        <div>
          <p className="stat-number">{s.ratePercent === null ? '–' : `${s.ratePercent}%`}</p>
          <p className="muted small">of the last {Math.min(10, s.mandatoryHeld)} attended{s.excused > 0 ? ' (excused not counted)' : ''}</p>
        </div>
        <div>
          <p className={'stat-number' + (s.unexcused > 0 ? ' danger-text' : '')}>{s.unexcused}</p>
          <p className="muted small">unexcused {s.unexcused === 1 ? 'absence' : 'absences'}</p>
        </div>
      </div>
      <div className="history-bar" role="img"
        aria-label={'Last ' + lastTen.length + ' mandatory events, oldest first: ' + lastTen.map(x => SEGMENT_LABEL[x] ?? x.toLowerCase()).join(', ')}>
        {lastTen.map((x, i) => <span key={i} className={'seg seg-' + x.toLowerCase()}/>)}
      </div>
      <p className="muted small">
        <CalendarDays size={14} aria-hidden="true"/> Attended {s.mandatoryAttended} of {s.mandatoryHeld} mandatory events this semester
        {s.excused > 0 ? `, ${s.excused} excused` : ''}. Excused absences don't add points.
      </p>
    </section>
  );
}

function groupByDay(events: MemberEvent[]): Array<[string, MemberEvent[]]> {
  const map = new Map<string, MemberEvent[]>();
  for (const e of events) {
    const key = dayKey(e.opens_at);
    map.set(key, [...(map.get(key) ?? []), e]);
  }
  return [...map.entries()];
}

function AbsenceTag({event: e}: {event: MemberEvent}) {
  if (e.status === 'EXCUSED' || e.status === 'ATTENDED') return null;
  if (e.absence_status === 'PENDING') return <span className="status warning">Excuse pending</span>;
  if (e.absence_status === 'APPROVED') return <span className="status excused">Excused</span>;
  if (e.absence_status === 'DENIED') return <span className="status">Excuse denied</span>;
  return null;
}

function EventList({events, onChange}: {events: MemberEvent[]; onChange: () => void}) {
  const [requesting, setRequesting] = useState<string | null>(null);
  if (events.length === 0) return null;
  return (
    <ul className="event-list">
      {events.map(e => {
        const status = STATUS[e.status];
        return (
          <li key={e.id} className={'event-item' + (e.status === 'CANCELLED' ? ' cancelled' : '')}>
            <div className="date-tile" aria-hidden="true">
              <span>{part(e.opens_at, {month: 'short'})}</span>
              <strong>{part(e.opens_at, {day: 'numeric'})}</strong>
              <span>{part(e.opens_at, {weekday: 'short'})}</span>
            </div>
            <div className="event-body">
              <h3 className="event-title">{e.title}</h3>
              <p className="muted small">
                {timeOf(e.opens_at)} · {e.category} · {e.status === 'ATTENDED' && e.awarded_points !== null ? `+${e.awarded_points}` : e.points} {e.points === 1 ? 'point' : 'points'}
              </p>
              {e.location && <p className="muted small"><MapPin size={13} aria-hidden="true"/> {e.location}</p>}
              <div className="event-tags">
                {e.mandatory && <span className="status mandatory">Mandatory</span>}
                {status.label && <span className={'status ' + status.tone}>{status.label}</span>}
                <AbsenceTag event={e}/>
              </div>
              {e.absence_status === 'DENIED' && e.absence_note && e.status !== 'ATTENDED' && (
                <p className="muted small">Officer's note: {e.absence_note}</p>
              )}
              {e.can_request_absence && requesting !== e.id && (
                <Button variant="ghost" onClick={() => setRequesting(e.id)}>Request excused absence</Button>
              )}
              {requesting === e.id && (
                <AbsenceForm event={e} onDone={() => { setRequesting(null); onChange(); }} onCancel={() => setRequesting(null)}/>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AbsenceForm({event, onDone, onCancel}: {event: MemberEvent; onDone: () => void; onCancel: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/absences', {eventId: event.id, reason: new FormData(e.currentTarget).get('reason')});
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="correction-form absence-form" onSubmit={submit}>
      <label>Why will you miss {event.title}?
        <textarea name="reason" required maxLength={1000} placeholder="Be specific. Officers review every request."/>
      </label>
      <p className="muted small">An officer approves or denies it. Excused absences don't count as missed, but they don't add points.</p>
      <div>
        <Button disabled={busy}>Submit request</Button>{' '}
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
    </form>
  );
}

const REQUEST_LABEL: Record<AbsenceRequest['status'], {label: string; tone: string}> = {
  PENDING: {label: 'Pending', tone: 'warning'},
  APPROVED: {label: 'Approved', tone: 'success'},
  DENIED: {label: 'Denied', tone: 'danger'},
  WITHDRAWN: {label: 'Withdrawn', tone: ''},
};

function AbsenceRequests({requests, error, onChange}: {requests: AbsenceRequest[] | null; error: string; onChange: () => void}) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  if (!error && (!requests || requests.length === 0)) return null;

  async function withdraw(id: string) {
    if (!confirm('Withdraw this request?')) return;
    setBusy(true);
    setActionError('');
    try {
      await api.post('/api/me/absences/' + id + '/withdraw', {});
      onChange();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="my-absences">
      <h2 id="my-absences">My absence requests</h2>
      {(error || actionError) && <p className="notice error" role="alert">{error || actionError}</p>}
      <ul className="entry-log">
        {requests?.map(r => (
          <li key={r.id}>
            <div className="request-head">
              <strong>{r.title}</strong>
              <span className="muted small"> · {shortDate(r.opens_at)}</span>
              <span className={'status ' + REQUEST_LABEL[r.status].tone}>{REQUEST_LABEL[r.status].label}</span>
            </div>
            <div className="small">{r.reason}</div>
            {r.decision_note && <div className="small muted">{r.decided_by_name ?? 'Officer'}: {r.decision_note}</div>}
            {r.status === 'PENDING' && <Button variant="ghost" disabled={busy} onClick={() => void withdraw(r.id)}>Withdraw</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
