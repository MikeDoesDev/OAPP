import {useEffect, useState} from 'react';
import {CalendarClock} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Badge, Row, Section, SkeletonRows} from '@/components/kit';
import {eventPaths, type EventsResponse, type MemberEvent} from '@/features/events/api';
import {DateTile} from '@/features/events/EventList';
import {eventStart} from '@/features/events/status';
import {comingUp, nextChangeAt, pointsLabel} from '@/features/progress/comingUp';
import {datePart, longDay, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/** The longest a timer may wait (setTimeout overflows past about 24.8 days). */
const MAX_WAIT = 2 ** 31 - 1;

/**
 * Home's "what's next?": the next three events, what each is worth, and which are mandatory. When none of them earns a
 * category the member still needs (`needed`), one line points to the next event that does.
 */
export function ComingUp({semester, needed}: {semester: string; needed: string[]}) {
  const {data, error, refresh} = useLiveQuery<EventsResponse>(eventPaths.list(semester), CALM);
  const [, rerender] = useState(0);
  const now = Date.now();
  const events = Array.isArray(data?.events) ? data!.events : null;
  const {next, hint} = comingUp(events ?? [], needed, now);
  const changeAt = nextChangeAt(next, now);

  // The moment a shown event ends or opens its check-in, look again so the next one slides in.
  useEffect(() => {
    if (changeAt === null) return;
    const timer = window.setTimeout(() => {
      rerender((n) => n + 1);
      refresh();
    }, Math.min(changeAt - Date.now() + 1000, MAX_WAIT));
    return () => window.clearTimeout(timer);
  }, [changeAt, refresh]);

  return (
    <Section title="Coming up" icon={CalendarClock} className="coming-up">
      {!events ? (
        error ? <ErrorMessage message={error} /> : <SkeletonRows count={3} label="Loading what's coming up" />
      ) : next.length === 0 ? (
        <p className="muted">Nothing else on the calendar yet.</p>
      ) : (
        <ul className="card-rows">
          {next.map((e) => (
            <ComingUpRow key={e.id} event={e} />
          ))}
        </ul>
      )}
      {hint && (
        <p className="coming-up-hint">
          Next chance for {hint.category}:{' '}
          <Link className="text-action" to={'/events/' + hint.event.id}>
            {hint.event.title}, {datePart(eventStart(hint.event), {weekday: 'short', month: 'short', day: 'numeric'})}
          </Link>
        </p>
      )}
    </Section>
  );
}

function ComingUpRow({event: e}: {event: MemberEvent}) {
  const start = eventStart(e);
  const points = pointsLabel(e);
  return (
    <Row
      to={'/events/' + e.id}
      leading={<DateTile iso={start} />}
      title={e.title}
      detail={
        <>
          <span className="sr-only">{longDay(start)}, </span>
          {e.all_day ? 'All day' : timeOnly(start)}
        </>
      }
    >
      <span className="coming-up-tags">
        {points && <Badge tone="success">{points}</Badge>}
        {e.mandatory && <Badge tone="brand">Mandatory</Badge>}
        {!points && !e.mandatory && <Badge>No points</Badge>}
        {e.status === 'OPEN' && <Badge tone="info">Check-in open</Badge>}
      </span>
    </Row>
  );
}
