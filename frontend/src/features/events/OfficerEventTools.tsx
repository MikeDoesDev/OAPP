import {useState} from 'react';
import {Pencil, Users} from 'lucide-react';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import type {MemberEvent} from '@/features/events/api';
import {EditEventSheet} from '@/features/officer/EditEventSheet';
import {officerPaths, type EventAttendanceResponse} from '@/features/officer/api';
import {checkInTier} from '@/features/officer/shared';
import {SharePanel} from '@/features/officer/SharePanel';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

/**
 * Officer tools right on the event page (spec decisions 21–22): Show link and QR, Change type or points (or Assign
 * points on a calendar-only event), Edit event, and the check-in count. Only for officers whose position runs this
 * event's type; members never see it, and the server checks the same permission on every call.
 */
export function OfficerEventTools({event, onChanged}: {event: MemberEvent; onChanged: () => void}) {
  const {perms} = useSession();
  const allowed = perms.canEvent({kind: event.kind, category: event.category});
  const live = useLiveQuery<EventAttendanceResponse>(allowed ? officerPaths.eventAttendance(event.id) : null, (data) => checkInTier(data?.event ? [data.event] : []));
  const [editing, setEditing] = useState<'points' | 'event' | null>(null);
  if (!allowed) return null;
  const row = live.data?.event;
  const count = typeof live.data?.validCount === 'number' ? live.data.validCount : null;
  const calendarOnly = event.kind === 'CALENDAR';
  const tools = (
    <>
      <Button variant="secondary" disabled={!row} onClick={() => setEditing('points')}>
        {calendarOnly ? 'Assign points' : 'Change type or points'}
      </Button>
      <Button variant="secondary" disabled={!row} onClick={() => setEditing('event')}>
        <Pencil size={16} aria-hidden="true" />
        Edit event
      </Button>
      {!calendarOnly && (
        <Button variant="quiet" asChild>
          <Link to={'/officer/events/' + event.id}>
            <Users size={16} aria-hidden="true" />
            {count === null ? 'Check-ins' : `${count} checked in`}
          </Link>
        </Button>
      )}
    </>
  );
  return (
    <section className="panel officer-tools" aria-labelledby="officer-tools-title">
      <h2 id="officer-tools-title">Officer tools</h2>
      {calendarOnly || !row ? <div className="button-row">{tools}</div> : <SharePanel event={row} manage>{tools}</SharePanel>}
      {editing && row && (
        <EditEventSheet
          event={row}
          checkIns={count ?? 0}
          startWithPoints={editing === 'points'}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            live.refresh();
            onChanged();
          }}
        />
      )}
    </section>
  );
}
