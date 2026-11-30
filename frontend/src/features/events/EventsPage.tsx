import {useState} from 'react';
import {CalendarDays, ClipboardList, Flame, QrCode, Search} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, PageHeader, Segmented, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {AbsenceRequests} from '@/features/events/AbsenceRequests';
import {eventPaths, type AbsenceRequest, type AttendanceSummary, type EventStatus, type EventsResponse, type MemberEvent} from '@/features/events/api';
import {EventCalendar} from '@/features/events/EventCalendar';
import {EventList} from '@/features/events/EventList';
import {TimeGrid, type GridMode} from '@/features/events/TimeGrid';
import {eventStart} from '@/features/events/status';
import {dayKey, longDay, todayCentral} from '@/lib/format';
import {Link, navigate} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type PastFilter = 'all' | 'attended' | 'missed' | 'mandatory';
const UPCOMING_FIRST = 12;
const PAST_FIRST = 15;

const PAST_FILTERS: Array<[PastFilter, string]> = [['all', 'All'], ['attended', 'Attended'], ['missed', 'Missed'], ['mandatory', 'Mandatory']];

export type EventsView = 'list' | GridMode | 'month';
const VIEW_KEY = 'events-view';
const VIEWS: EventsView[] = ['list', 'day', '3day', 'week', 'month'];

/** The address for a view, e.g. /events/calendar?mode=week&day=2026-12-03. Month without a mode stays /events/calendar. */
export function eventsAddress(view: EventsView, day?: string | null): string {
  if (view === 'list') return '/events';
  const q = new URLSearchParams();
  if (view !== 'month') q.set('mode', view);
  if (day) q.set('day', day);
  return '/events/calendar' + (q.toString() ? '?' + q.toString() : '');
}

/** Where the Events tab goes: the last view chosen on this device, Week to start (mobile-ux-plan item 3, decision U1). */
export function eventsHome(): string {
  try {
    const saved = localStorage.getItem(VIEW_KEY) as EventsView | null;
    return eventsAddress(saved && VIEWS.includes(saved) ? saved : 'week');
  } catch {
    return eventsAddress('week');
  }
}

function viewFromAddress(view: 'list' | 'calendar'): EventsView {
  if (view === 'list') return 'list';
  const mode = new URLSearchParams(window.location.search).get('mode');
  return mode === 'day' || mode === '3day' || mode === 'week' ? mode : 'month';
}

/**
 * Member Events page: attendance record, what's happening now, upcoming and past events. Shown as a list, a day,
 * 3-day or week time grid, or the month grid (docs/mobile-ux-plan.md item 3).
 */
export function EventsPage({semester, view: route}: {semester: string; view: 'list' | 'calendar'}) {
  const [view, setView] = useState<EventsView>(() => viewFromAddress(route));
  const [anchor, setAnchor] = useState(() => {
    const day = new URLSearchParams(window.location.search).get('day');
    return day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : todayCentral();
  });
  const show = (next: EventsView, day = anchor) => {
    setView(next);
    setAnchor(day);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* private mode: remembered for this visit only */
    }
    navigate(eventsAddress(next, next === 'list' ? null : day), {replace: true, keepScroll: true});
  };
  const live = useLiveQuery<EventsResponse>(eventPaths.list(semester));
  const requests = useLiveQuery<AbsenceRequest[]>(eventPaths.absences(semester));
  const [filter, setFilter] = useState<PastFilter>('all');
  // Search as you type (mobile-ux-plan item 13): title, category or place. While searching, every match shows.
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const searching = needle !== '';
  const events = live.data?.events ?? [];
  const matching = searching ? events.filter((e) => matchesEvent(e, needle)) : events;
  const now = matching.filter((e) => e.status === 'OPEN' || e.status === 'HAPPENING');
  const upcoming = matching.filter((e) => e.status === 'UPCOMING');
  const allPast = matching.filter((e) => e.status !== 'OPEN' && e.status !== 'UPCOMING' && e.status !== 'HAPPENING').reverse();
  // A full org calendar has a couple of hundred entries: show the next few weeks and the recent past first.
  const [moreUpcoming, setMoreUpcoming] = useState(false);
  const [morePast, setMorePast] = useState(false);
  const past = allPast.filter(
    (e) =>
      filter === 'all' ||
      (filter === 'attended' && (e.status === 'ATTENDED' || e.status === 'LATE')) ||
      (filter === 'missed' && e.status === 'MISSED') ||
      (filter === 'mandatory' && e.mandatory),
  );
  const refresh = () => {
    live.refresh();
    requests.refresh();
  };

  return (
    <>
      <PageHeader
        title="Events"
        description="What's coming up, and how you did at past events."
        actions={
          <Button variant="outline" asChild>
            <Link to="/attendance">
              <ClipboardList size={17} aria-hidden="true" />
              My attendance
            </Link>
          </Button>
        }
      />
      <div className="view-switch">
        <Segmented
          label="Show events as"
          value={view}
          onChange={(v) => show(v as EventsView)}
          options={[
            {value: 'list', label: 'List'},
            {value: 'day', label: 'Day'},
            {value: '3day', label: '3 Days'},
            {value: 'week', label: 'Week'},
            {value: 'month', label: 'Month'},
          ]}
        />
      </div>
      {live.error && <ErrorMessage message={live.error} />}
      {!live.data && !live.error && <SkeletonRows count={4} label="Loading events" />}

      {live.data && <AttendanceCard summary={live.data.summary} events={events} />}

      {live.data && view === 'month' && <EventCalendar events={events} onChange={refresh} />}
      {live.data && (view === 'day' || view === '3day' || view === 'week') && (
        <TimeGrid events={events} mode={view} anchor={anchor} onAnchor={(d) => show(view, d)} onDay={(d) => show('day', d)} />
      )}

      {live.data && view === 'list' && (
        <>
          {events.length > 0 && (
            <div className="event-search">
              <label className="search-label">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Search events</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events by name, category or place" />
              </label>
              {searching && (
                <p className="muted small" role="status">
                  {matching.length === 0 ? 'No events match.' : `${matching.length} ${matching.length === 1 ? 'event matches' : 'events match'}.`}
                </p>
              )}
            </div>
          )}

          {events.length === 0 && (
            <EmptyState icon={CalendarDays} title="No events posted yet">
              Officers add events here as they're scheduled. When one is happening, scan its QR code at the event to check in.
            </EmptyState>
          )}

          {now.length > 0 && (
            <section className="panel now-panel" aria-labelledby="events-now">
              <h2 id="events-now">Happening now</h2>
              <p className="muted small">
                <QrCode size={15} aria-hidden="true" /> Scan the QR code at the event to check in.
              </p>
              <EventList events={now} onChange={refresh} />
            </section>
          )}

          {events.length > 0 && (!searching || upcoming.length > 0) && (
            <section className="panel" aria-labelledby="events-upcoming">
              <h2 id="events-upcoming">Upcoming</h2>
              {upcoming.length === 0 && <p className="muted">Nothing else is scheduled yet. New events show up here as officers post them.</p>}
              {groupByDay(moreUpcoming || searching ? upcoming : upcoming.slice(0, UPCOMING_FIRST)).map(([day, list]) => (
                <div key={day} className="event-day">
                  <h3 className="event-day-heading">{longDay(eventStart(list[0]))}</h3>
                  <EventList events={list} onChange={refresh} />
                </div>
              ))}
              {!moreUpcoming && !searching && upcoming.length > UPCOMING_FIRST && (
                <Button variant="outline" className="show-more" onClick={() => setMoreUpcoming(true)}>
                  Show {upcoming.length - UPCOMING_FIRST} more upcoming
                </Button>
              )}
            </section>
          )}

          {allPast.length > 0 && (
            <section className="panel" aria-labelledby="events-past">
              <h2 id="events-past">Past</h2>
              <div className="chip-row" role="group" aria-label="Filter past events">
                {PAST_FILTERS.map(([value, label]) => (
                  <button key={value} type="button" className={filter === value ? 'chip active' : 'chip'} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                    {label}
                  </button>
                ))}
              </div>
              {past.length === 0 && <p className="muted">No past events match this filter.</p>}
              <EventList events={morePast || searching ? past : past.slice(0, PAST_FIRST)} onChange={refresh} />
              {!morePast && !searching && past.length > PAST_FIRST && (
                <Button variant="outline" className="show-more" onClick={() => setMorePast(true)}>
                  Show {past.length - PAST_FIRST} earlier events
                </Button>
              )}
            </section>
          )}
        </>
      )}

      <AbsenceRequests requests={Array.isArray(requests.data) ? requests.data : null} error={requests.error} onChange={refresh} />
    </>
  );
}

const SEGMENT_LABEL: Partial<Record<EventStatus, string>> = {ATTENDED: 'attended', LATE: 'late', EXCUSED: 'excused', MISSED: 'missed', CREDIT_REMOVED: 'credit removed'};

/**
 * Streak, recent rate and unexcused count for mandatory events, with a strip of the last ten. Shown above both the
 * list and the calendar. Before the semester's first mandatory event it says when the record starts, instead of
 * disappearing.
 */
export function AttendanceCard({summary: s, events}: {summary: AttendanceSummary | null | undefined; events: MemberEvent[]}) {
  if (!s || !(s.mandatoryHeld > 0)) {
    const next = events.find((e) => e.mandatory && (e.status === 'UPCOMING' || e.status === 'OPEN'));
    return (
      <section className="panel attendance-card" aria-labelledby="attendance-record">
        <h2 id="attendance-record" className="small-heading">
          Mandatory attendance
        </h2>
        <p className="muted">
          Your record starts after the first mandatory event this semester.
          {next ? (
            <>
              {' '}The next one is <Link to={'/events/' + next.id}>{next.title}</Link>, {longDay(eventStart(next))}.
            </>
          ) : (
            ' None are scheduled yet.'
          )}
        </p>
      </section>
    );
  }
  const lastTen = s.lastTen ?? [];
  return (
    <section className="panel attendance-card" aria-labelledby="attendance-record">
      <h2 id="attendance-record" className="small-heading">
        Mandatory attendance
      </h2>
      <div className="attendance-stats">
        <div>
          <p className="stat-number">
            <Flame size={26} aria-hidden="true" className="flame" />
            {s.streak}
          </p>
          <p className="muted small">{s.streak === 1 ? 'event' : 'events'} in a row</p>
        </div>
        <div>
          <p className="stat-number">{s.ratePercent === null ? '–' : `${s.ratePercent}%`}</p>
          <p className="muted small">
            of the last {Math.min(10, s.mandatoryHeld)} attended{s.excused > 0 ? ' (excused not counted)' : ''}
          </p>
        </div>
        <div>
          <p className={'stat-number' + (s.unexcused > 0 ? ' danger-text' : '')}>{s.unexcused}</p>
          <p className="muted small">unexcused {s.unexcused === 1 ? 'absence' : 'absences'}</p>
        </div>
      </div>
      <div
        className="history-bar"
        role="img"
        aria-label={'Last ' + lastTen.length + ' mandatory events, oldest first: ' + lastTen.map((x) => SEGMENT_LABEL[x] ?? x.toLowerCase()).join(', ')}
      >
        {lastTen.map((x, i) => (
          <span key={i} className={'seg seg-' + x.toLowerCase()} />
        ))}
      </div>
      <p className="muted small">
        <CalendarDays size={14} aria-hidden="true" /> Attended {s.mandatoryAttended} of {s.mandatoryHeld} mandatory events this semester
        {s.excused > 0 ? `, ${s.excused} excused` : ''}. Excused absences don't add points.
      </p>
    </section>
  );
}

function groupByDay(events: MemberEvent[]): Array<[string, MemberEvent[]]> {
  const map = new Map<string, MemberEvent[]>();
  for (const e of events) {
    const key = dayKey(eventStart(e));
    map.set(key, [...(map.get(key) ?? []), e]);
  }
  return [...map.entries()];
}

/** An event matches when its title, category or place contains the search text. */
function matchesEvent(e: MemberEvent, needle: string): boolean {
  return [e.title, e.category ?? '', e.location ?? ''].join(' ').toLocaleLowerCase().includes(needle);
}
