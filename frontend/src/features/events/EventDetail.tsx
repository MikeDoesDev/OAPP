import {Suspense, useEffect, useRef, useState} from 'react';
import {CalendarPlus, Clock, ExternalLink, MapPin, QrCode, Star} from 'lucide-react';
import {onDemand} from '@/app/onDemand';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, PageHeader, Skeleton} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {AbsenceSheet} from '@/features/events/AbsenceSheet';
import {eventPaths, type EventsResponse, type MemberEvent} from '@/features/events/api';
import {PointRequestSheet, canRequestPoints, myPointRequestsPath, pendingEventIds, type PointRequest} from '@/features/events/PointRequests';
import {typeLine} from '@/features/events/types';
import {DateTile} from '@/features/events/EventList';
import {progressPaths, type MyRequirement} from '@/features/progress/api';
import {RequirementBox} from '@/features/progress/Requirements';
import {EVENT_STATUS, EventBadges, eventEnd, eventStart, isCalendarOnly, pointsText, windowDiffers} from '@/features/events/status';
import {longDay, timeOnly} from '@/lib/format';
import {Link, navigate} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {CopyForSlack, DiscussInSlack, useSlackLinks} from '@/lib/slack';

/** Pre-filled when a check-in saved with no signal reached the server after check-in closed (T14). */
const RECONNECTED_LATE = 'I checked in at the event, but my phone had no signal. The app sent my check-in after check-in closed.';

/** One event for a member: when and where, what it's worth, their status, and what they can do about it. */
// Officers only, so members never download the officer tools.
const OfficerEventTools = onDemand(() => import('@/features/events/OfficerEventTools'), (m) => m.OfficerEventTools);

export function EventDetail({semester, id}: {semester: string; id: string}) {
  const {isOfficer} = useSession();
  const live = useLiveQuery<EventsResponse>(eventPaths.list(semester), CALM);
  const slack = useSlackLinks();
  const [requesting, setRequesting] = useState(false);
  const [askingPoints, setAskingPoints] = useState(false);
  // ?request=points (from a saved check-in that arrived too late) opens the point request, pre-filled, once.
  const [fromCheckIn] = useState(() => new URLSearchParams(window.location.search).get('request') === 'points');
  const openedFromCheckIn = useRef(false);
  const pointRequests = useLiveQuery<PointRequest[]>(myPointRequestsPath(semester), CALM);
  const requirements = useLiveQuery<MyRequirement[]>(progressPaths.requirements(semester), CALM);
  const event = live.data?.events.find((e) => e.id === id);
  const back = {to: '/events', label: 'Events'};
  const requestsKnown = pointRequests.data !== null || !!pointRequests.error;
  useEffect(() => {
    if (!fromCheckIn || openedFromCheckIn.current || !event || !requestsKnown) return;
    openedFromCheckIn.current = true;
    if (canRequestPoints(event, pendingEventIds(pointRequests.data))) setAskingPoints(true);
    void navigate('/events/' + id, {replace: true, keepScroll: true});
  }, [fromCheckIn, event, requestsKnown, pointRequests.data, id]);

  if (!live.data)
    return (
      <>
        <PageHeader title="Event" back={back} />
        {live.error ? (
          <ErrorMessage message={live.error} />
        ) : (
          <section className="panel" role="status" aria-label="Loading the event">
            <Skeleton width="55%" height={26} />
            <Skeleton width="38%" height={14} />
          </section>
        )}
      </>
    );

  if (!event)
    return (
      <>
        <PageHeader title="Event" back={back} />
        <EmptyState
          title="This event isn't in the selected semester"
          action={
            <Button asChild>
              <Link to="/events">See all events</Link>
            </Button>
          }
        >
          It may have been removed, or it belongs to another semester. Switch semesters at the top of the page.
        </EmptyState>
      </>
    );

  const status = EVENT_STATUS[event.status];
  const pending = pendingEventIds(pointRequests.data);
  const pointsWaiting = pending.has(event.id);
  const mayAskPoints = canRequestPoints(event, pending);

  return (
    <>
      <PageHeader title={event.title} back={back} />
      <section className={'panel event-detail' + (event.status === 'CANCELLED' ? ' cancelled' : '')} aria-label="Event details">
        <div className="event-detail-top">
          <DateTile iso={eventStart(event)} />
          <ul className="fact-list">
            <li>
              <Clock size={17} aria-hidden="true" />
              <span>
                <strong>{longDay(eventStart(event))}</strong>
                <br />
                {event.all_day
                  ? 'All day'
                  : isCalendarOnly(event) || windowDiffers(event)
                    ? `${timeOnly(eventStart(event))} – ${timeOnly(eventEnd(event))} Central`
                    : `Check-in ${timeOnly(event.opens_at)} – ${timeOnly(event.closes_at)} Central`}
                {!event.all_day && !isCalendarOnly(event) && windowDiffers(event) && (
                  <>
                    <br />
                    Check-in {timeOnly(event.opens_at)} – {timeOnly(event.closes_at)}
                  </>
                )}
                {event.late_after ? ` · late after ${timeOnly(event.late_after)}` : ''}
              </span>
            </li>
            {event.location && (
              <li>
                <MapPin size={17} aria-hidden="true" />
                <span>
                  <strong>{event.location}</strong>
                  <br />
                  <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(event.location + ', College Station, TX')} target="_blank" rel="noreferrer">
                    Open in Maps <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </span>
              </li>
            )}
            <li>
              <Star size={17} aria-hidden="true" />
              {isCalendarOnly(event) ? (
                <span>
                  <strong>No points</strong>
                  <br />
                  On the One Army calendar. There is no check-in for it.
                </span>
              ) : (
              <span>
                <strong>
                  {typeLine(event.category, pointsText(event))}
                </strong>
                <br />
                {event.mandatory ? 'Mandatory: missing it without an excuse counts as an absence.' : 'Optional event.'}
              </span>
              )}
            </li>
          </ul>
        </div>

        {Array.isArray(requirements.data) && requirements.data.some((r) => r.eventId === event.id) && (
          <RequirementBox r={requirements.data.find((r) => r.eventId === event.id)!} />
        )}

        <div className="event-status-box">
          <h2>Your status</h2>
          <EventBadges event={event} />
          <p className="muted">{status.explain}</p>
          {event.absence_status === 'PENDING' && event.status !== 'ATTENDED' && (
            <p className="muted small">Your excuse request is waiting for an officer.</p>
          )}
          {event.absence_status === 'DENIED' && event.absence_note && event.status !== 'ATTENDED' && (
            <p className="muted small">Officer's note: {event.absence_note}</p>
          )}
          {pointsWaiting && <p className="muted small">Your point request for this event is waiting for an officer.</p>}
        </div>

        <div className="button-row">
          {event.status === 'OPEN' && (
            <p className="notice open-notice">
              <QrCode size={16} aria-hidden="true" /> Check-in is open. Scan the QR code at the event with your phone's camera.
            </p>
          )}
          {event.can_request_absence && <Button onClick={() => setRequesting(true)}>Request excused absence</Button>}
          {mayAskPoints && (
            <Button variant={event.can_request_absence ? 'secondary' : 'primary'} onClick={() => setAskingPoints(true)}>
              Were you there? Request points
            </Button>
          )}
          {(event.status === 'UPCOMING' || event.status === 'OPEN' || event.status === 'HAPPENING') && (
            <Button variant="secondary" onClick={() => downloadIcs(event)}>
              <CalendarPlus size={17} aria-hidden="true" />
              Add to calendar
            </Button>
          )}
          <CopyForSlack text={slackText(event)} />
          <DiscussInSlack links={slack} topic={event.category} />
        </div>
      </section>

      {isOfficer && (
        <Suspense fallback={null}>
          <OfficerEventTools event={event} onChanged={live.refresh} />
        </Suspense>
      )}

      {askingPoints && (
        <PointRequestSheet
          semester={semester}
          event={event}
          description={fromCheckIn ? RECONNECTED_LATE : undefined}
          onClose={() => setAskingPoints(false)}
          onSent={() => {
            setAskingPoints(false);
            pointRequests.refresh();
          }}
        />
      )}

      {requesting && (
        <AbsenceSheet
          event={event}
          open
          onClose={() => setRequesting(false)}
          onSent={() => {
            setRequesting(false);
            live.refresh();
          }}
        />
      )}
    </>
  );
}

const icsTime = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (value: string) => value.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** "*Firesides* · Thursday, December 3, 6:30 PM–8:00 PM CT · Rudder 301" plus the event's page. Never a check-in link. */
function slackText(event: MemberEvent): string {
  const when = event.all_day ? `${longDay(eventStart(event))}, all day` : `${longDay(eventStart(event))}, ${timeOnly(eventStart(event))}–${timeOnly(eventEnd(event))} CT`;
  const bits = [`*${event.title}*`, when, event.location, isCalendarOnly(event) ? null : typeLine(event.category, pointsText(event))].filter(Boolean);
  return bits.join(' · ') + '\n' + window.location.origin + '/events/' + event.id;
}

/** Saves a one-event calendar file that Apple, Google and Outlook calendars can open. Built on the device; nothing is sent anywhere. */

function downloadIcs(event: MemberEvent) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//One Army//Points//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@onearmy-points`,
    `DTSTAMP:${icsTime(new Date().toISOString())}`,
    `DTSTART:${icsTime(eventStart(event))}`,
    `DTEND:${icsTime(eventEnd(event))}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    `DESCRIPTION:${icsText(`${typeLine(event.category, `${event.points} ${event.points === 1 ? 'point' : 'points'}`)}${event.mandatory ? ' · Mandatory' : ''}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], {type: 'text/calendar;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = event.title.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
