import {useSession} from '@/app/session';
import {useState} from 'react';
import {CalendarDays, MapPin, Pencil, Star} from 'lucide-react';
import {Badge, PageHeader} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {EventRow} from '@/features/officer/api';
import {EditEventSheet} from '@/features/officer/EditEventSheet';
import {RequirementPanel} from '@/features/officer/RequirementPanel';
import {formatTime, longDay, timeOnly} from '@/lib/format';

/**
 * Officer page for a calendar-only event (e.g. one imported from the One Army Google Calendar). It has no check-in,
 * QR or attendance. Officers edit it in full, give it a point requirement, or assign points (which gives it check-in).
 */
export function CalendarEventPage({event, onChanged}: {event: EventRow; onChanged: () => void}) {
  const [panel, setPanel] = useState<'points' | 'edit' | null>(null);
  const {perms} = useSession();
  const manage = perms.canEvent(event);
  const when = event.all_day ? `${longDay(event.opens_at)} · all day` : `${formatTime(event.opens_at)} – ${timeOnly(event.closes_at)}`;

  return (
    <>
      <PageHeader
        title={event.title}
        back={{to: '/officer/events', label: 'Events'}}
        description="On the calendar only: members see it, but it has no check-in or points."
        actions={
          manage && <Button onClick={() => setPanel('points')}>
            <Star size={17} aria-hidden="true" />
            Assign points
          </Button>
        }
      />
      <section className="panel" aria-label="Event summary">
        <ul className="fact-list">
          <li>
            <CalendarDays size={17} aria-hidden="true" />
            <span>
              <strong>{when}</strong>
            </span>
          </li>
          <li>
            <MapPin size={17} aria-hidden="true" />
            <span>
              <strong>{event.location ?? 'No place set'}</strong>
            </span>
          </li>
        </ul>
        <p className="event-tags">
          <Badge>Calendar only</Badge>
          {event.restricted && <Badge>Restricted</Badge>}
        </p>
        <div className="button-row">
          {manage && (
            <Button variant="secondary" onClick={() => setPanel('edit')}>
              <Pencil size={16} aria-hidden="true" />
              Edit event
            </Button>
          )}
        </div>
      </section>

      <RequirementPanel key={event.id} event={event} />

      {panel && (
        <EditEventSheet
          event={event}
          checkIns={0}
          startWithPoints={panel === 'points'}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
