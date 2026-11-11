import {useState} from 'react';
import {CalendarDays, ClipboardList, MapPin, QrCode} from 'lucide-react';
import {Button} from './components/ui/button';
import {useLiveQuery} from './useLiveQuery';

export type EventStatus = 'ATTENDED' | 'CREDIT_REMOVED' | 'OPEN' | 'UPCOMING' | 'MISSED' | 'NOT_ATTENDED' | 'CANCELLED';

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
};

type EventsResponse = {events: MemberEvent[]; summary: {mandatoryHeld: number; mandatoryAttended: number}};

const ZONE = 'America/Chicago';
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(new Date(iso));
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, hour: 'numeric', minute: '2-digit'}).format(new Date(iso));
const part = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', {timeZone: ZONE, ...opts}).format(new Date(iso));
const longDay = (iso: string) => part(iso, {weekday: 'long', month: 'long', day: 'numeric'});

const STATUS: Record<EventStatus, {label: string; tone: string}> = {
  ATTENDED: {label: 'Attended', tone: 'success'},
  CREDIT_REMOVED: {label: 'Credit removed', tone: 'warning'},
  OPEN: {label: 'Check-in open', tone: 'open'},
  UPCOMING: {label: '', tone: ''},
  MISSED: {label: 'Missed', tone: 'danger'},
  NOT_ATTENDED: {label: "Didn't attend", tone: ''},
  CANCELLED: {label: 'Cancelled', tone: ''},
};

type PastFilter = 'all' | 'attended' | 'missed' | 'mandatory';

/** Member Events page: happening now, upcoming and past events with your status. */
export function EventsPage({semester, openHistory}: {semester: string; openHistory: () => void}) {
  const live = useLiveQuery<EventsResponse>('/api/me/events?semesterId=' + semester);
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
  const summary = live.data?.summary;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Events</h1>
          <p className="muted">What's coming up, and how you did at past events.</p>
          {summary && summary.mandatoryHeld > 0 && (
            <p className="semester-due small">
              <CalendarDays size={15} aria-hidden="true"/>
              Mandatory events: attended {summary.mandatoryAttended} of {summary.mandatoryHeld}
            </p>
          )}
        </div>
        <Button variant="outline" onClick={openHistory}><ClipboardList size={17}/>My attendance</Button>
      </div>
      {live.error && <p className="notice error" role="alert">{live.error}</p>}
      {!live.data && !live.error && <p role="status">Loading events…</p>}

      {now.length > 0 && (
        <section className="panel" aria-labelledby="events-now">
          <h2 id="events-now">Happening now</h2>
          <p className="muted small"><QrCode size={15} aria-hidden="true"/> Scan the QR code at the event to check in.</p>
          <EventList events={now}/>
        </section>
      )}

      <section className="panel" aria-labelledby="events-upcoming">
        <h2 id="events-upcoming">Upcoming</h2>
        {live.data && upcoming.length === 0 && <p className="muted">No upcoming events have been posted yet.</p>}
        {groupByDay(upcoming).map(([day, list]) => (
          <div key={day} className="event-day">
            <h3 className="event-day-heading">{longDay(list[0].opens_at)}</h3>
            <EventList events={list}/>
          </div>
        ))}
      </section>

      <section className="panel" aria-labelledby="events-past">
        <div className="section-heading">
          <h2 id="events-past">Past</h2>
        </div>
        <div className="chip-row" role="group" aria-label="Filter past events">
          {(['all', 'attended', 'missed', 'mandatory'] as PastFilter[]).map(f => (
            <button key={f} type="button" className={filter === f ? 'chip active' : 'chip'} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        {live.data && past.length === 0 && <p className="muted">No past events match.</p>}
        <EventList events={past}/>
      </section>
    </>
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

function EventList({events}: {events: MemberEvent[]}) {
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
              <h4>{e.title}</h4>
              <p className="muted small">
                {timeOf(e.opens_at)} · {e.category} · {e.status === 'ATTENDED' && e.awarded_points !== null ? `+${e.awarded_points}` : e.points} {e.points === 1 ? 'point' : 'points'}
              </p>
              {e.location && <p className="muted small"><MapPin size={13} aria-hidden="true"/> {e.location}</p>}
              <div className="event-tags">
                {e.mandatory && <span className="status mandatory">Mandatory</span>}
                {status.label && <span className={'status ' + status.tone}>{status.label}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
