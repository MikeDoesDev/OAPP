import {useState} from 'react';
import {ChevronRight, History, MapPin} from 'lucide-react';
import {Badge, CardChip} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {AbsenceSheet} from '@/features/events/AbsenceSheet';
import type {MemberEvent} from '@/features/events/api';
import {DateTile} from '@/features/events/EventList';
import {PointRequestSheet, canRequestPoints, myPointRequestsPath, pendingEventIds, type PointRequest} from '@/features/events/PointRequests';
import {EVENT_STATUS, eventStart, isCalendarOnly} from '@/features/events/status';
import {timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type PastFilter = 'all' | 'attended' | 'missed' | 'mandatory';
const PAST_FILTERS: Array<[PastFilter, string]> = [['all', 'All'], ['attended', 'Attended'], ['missed', 'Missed'], ['mandatory', 'Mandatory']];
const PAST_FIRST = 15;

const earned = (e: MemberEvent) => (e.status === 'ATTENDED' || e.status === 'LATE') && e.awarded_points !== null;
const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/**
 * Past events on the Events list: one card per event, newest first. Every event you attend adds to the semester's
 * total, so an attended card shows what it earned and the total it brought you to. The tally at the top is that total.
 * `events` arrive newest first and unfiltered, so the running total never depends on the filter.
 */
export function PastEvents({semester, events, searching, onChange}: {semester: string; events: MemberEvent[]; searching: boolean; onChange: () => void}) {
  const [filter, setFilter] = useState<PastFilter>('all');
  const [more, setMore] = useState(false);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [askingPoints, setAskingPoints] = useState<string | null>(null);
  const requests = useLiveQuery<PointRequest[]>(myPointRequestsPath(semester), CALM);
  const pending = pendingEventIds(requests.data);
  const now = Date.now();

  // Oldest first, add up what each attended event earned.
  const totals = new Map<string, number>();
  const stack: Array<{id: string; points: number; title: string}> = [];
  let total = 0;
  for (const e of [...events].reverse()) {
    if (!earned(e)) continue;
    total += e.awarded_points!;
    totals.set(e.id, total);
    stack.push({id: e.id, points: e.awarded_points!, title: e.title});
  }
  const attended = stack.length;

  const shown = events.filter(
    (e) =>
      filter === 'all' ||
      (filter === 'attended' && (e.status === 'ATTENDED' || e.status === 'LATE')) ||
      (filter === 'missed' && e.status === 'MISSED') ||
      (filter === 'mandatory' && e.mandatory),
  );
  const list = more || searching ? shown : shown.slice(0, PAST_FIRST);

  return (
    <section className="past-events" aria-labelledby="events-past">
      <div className="card-head">
        <CardChip id="events-past" icon={History}>
          Past events
        </CardChip>
      </div>
      {attended > 0 && (
        <p className="past-tally">
          <span>
            <strong>{attended}</strong> {attended === 1 ? 'event' : 'events'} attended
          </span>
          <span>
            <strong>{total}</strong> {total === 1 ? 'point' : 'points'} earned
          </span>
        </p>
      )}
      {attended > 0 && (
        // One block per event attended, oldest first, as wide as the points it earned: the semester building up.
        <div className="past-stack" role="img" aria-label={`Points built up, oldest first: ${stack.map((b) => `${b.title} +${b.points}`).join(', ')}`}>
          {stack.map((b) => (
            <span key={b.id} style={{flexGrow: Math.max(1, b.points)}} />
          ))}
        </div>
      )}
      <div className="chip-row" role="group" aria-label="Filter past events">
        {PAST_FILTERS.map(([value, label]) => (
          <button key={value} type="button" className={filter === value ? 'chip active' : 'chip'} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted">No past events match this filter.</p>}
      <ul className="past-cards">
        {list.map((e) => {
          const status = EVENT_STATUS[e.status];
          const got = earned(e);
          const calendar = isCalendarOnly(e);
          const tone = got ? (e.status === 'LATE' ? 'warning' : 'success') : e.status === 'MISSED' ? 'danger' : e.status === 'EXCUSED' ? 'warning' : 'quiet';
          return (
            <li key={e.id} className={'past-card ' + tone + (e.status === 'CANCELLED' ? ' cancelled' : '')}>
              <Link className="past-card-link" to={'/events/' + e.id}>
                <DateTile iso={eventStart(e)} />
                <div className="row-body">
                  <div className="row-top">
                    <h3 className="row-title">{e.title}</h3>
                    {status.label && <Badge tone={status.tone}>{status.label}</Badge>}
                  </div>
                  <p className="row-meta">
                    <span>{e.all_day ? 'All day' : timeOnly(eventStart(e))}</span>
                    {!calendar && e.category && <span>{e.category}</span>}
                    {!calendar && !got && <span>{pts(e.points)}</span>}
                    {e.location && (
                      <span>
                        <MapPin size={12} aria-hidden="true" /> {e.location}
                      </span>
                    )}
                  </p>
                  {(e.mandatory || e.absence_status || pending.has(e.id)) && (
                    <div className="event-tags">
                      {e.mandatory && <Badge tone="brand">Mandatory</Badge>}
                      {pending.has(e.id) && <Badge tone="warning">Points requested</Badge>}
                      {e.status !== 'EXCUSED' && e.status !== 'ATTENDED' && e.absence_status === 'PENDING' && <Badge tone="warning">Excuse pending</Badge>}
                      {e.status !== 'EXCUSED' && e.status !== 'ATTENDED' && e.absence_status === 'DENIED' && <Badge>Excuse denied</Badge>}
                    </div>
                  )}
                  {got && (
                    <p className="past-earned">
                      <span className="points-earned">+{pts(e.awarded_points!)}</span>
                      <span>{pts(totals.get(e.id) ?? 0)} so far</span>
                    </p>
                  )}
                </div>
                <ChevronRight className="row-chevron" size={18} aria-hidden="true" />
              </Link>
              {e.absence_status === 'DENIED' && e.absence_note && e.status !== 'ATTENDED' && (
                <p className="past-card-note row-note">Officer's note: {e.absence_note}</p>
              )}
              {(e.can_request_absence || canRequestPoints(e, pending, now)) && (
                <div className="past-card-actions">
                  {canRequestPoints(e, pending, now) && (
                    <Button variant="secondary" onClick={() => setAskingPoints(e.id)}>
                      I was there: request points<span className="sr-only"> for {e.title}</span>
                    </Button>
                  )}
                  {e.can_request_absence && (
                    <Button variant="secondary" onClick={() => setRequesting(e.id)}>
                      Request excused absence
                    </Button>
                  )}
                </div>
              )}
              {askingPoints === e.id && (
                <PointRequestSheet
                  semester={semester}
                  event={e}
                  onClose={() => setAskingPoints(null)}
                  onSent={() => {
                    setAskingPoints(null);
                    requests.refresh();
                  }}
                />
              )}
              {requesting === e.id && (
                <AbsenceSheet
                  event={e}
                  open
                  onClose={() => setRequesting(null)}
                  onSent={() => {
                    setRequesting(null);
                    onChange();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {!more && !searching && shown.length > PAST_FIRST && (
        <Button variant="secondary" className="show-more" onClick={() => setMore(true)}>
          Show {shown.length - PAST_FIRST} earlier events
        </Button>
      )}
    </section>
  );
}
