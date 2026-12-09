import {useState} from 'react';
import {ChevronRight, MapPin} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {AbsenceSheet} from '@/features/events/AbsenceSheet';
import type {MemberEvent} from '@/features/events/api';
import {EventBadges, eventMeta, eventStart} from '@/features/events/status';
import {datePart, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';

/** Month / day / weekday block that starts every event row. */
export function DateTile({iso}: {iso: string}) {
  return (
    <div className="date-tile" aria-hidden="true">
      <span>{datePart(iso, {month: 'short'})}</span>
      <strong>{datePart(iso, {day: 'numeric'})}</strong>
      <span>{datePart(iso, {weekday: 'short'})}</span>
    </div>
  );
}

/**
 * Events as rows. Tapping a row opens the event; a missed mandatory event offers the excuse form right here.
 * {@code note} adds a short line under the title, e.g. "Day 2 of 3" on the calendar.
 */
export function EventList({events, onChange, note}: {events: MemberEvent[]; onChange: () => void; note?: (e: MemberEvent) => string | undefined}) {
  const [requesting, setRequesting] = useState<string | null>(null);
  if (events.length === 0) return null;
  return (
    <ul className="event-list">
      {events.map((e) => (
        <li key={e.id} className={'event-item' + (e.status === 'CANCELLED' ? ' cancelled' : '')}>
          <Link className="event-link" to={'/events/' + e.id}>
            <DateTile iso={eventStart(e)} />
            <div className="event-body">
              <h3 className="event-title">{e.title}</h3>
              {note?.(e) && <p className="small event-note-line">{note(e)}</p>}
              <p className="muted small">{eventMeta(e, timeOnly)}</p>
              {e.location && (
                <p className="muted small">
                  <MapPin size={13} aria-hidden="true" /> {e.location}
                </p>
              )}
              <EventBadges event={e} />
            </div>
            <ChevronRight className="event-chevron" size={18} aria-hidden="true" />
          </Link>
          {e.absence_status === 'DENIED' && e.absence_note && e.status !== 'ATTENDED' && (
            <p className="event-note muted small">Officer's note: {e.absence_note}</p>
          )}
          {e.can_request_absence && (
            <div className="event-actions">
              <Button variant="secondary" onClick={() => setRequesting(e.id)}>
                Request excused absence
              </Button>
            </div>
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
      ))}
    </ul>
  );
}
