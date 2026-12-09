import {useState} from 'react';
import {Check, HeartHandshake} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, Card, Row, SectionHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {useSession} from '@/app/session';
import {DateTile} from '@/features/events/EventList';
import {eventStart} from '@/features/events/status';
import {Avatar} from '@/features/me/Profile';
import {PaceBadge} from '@/features/progress/Pace';
import {pointsLabel} from '@/features/progress/comingUp';
import {buddyPaths, checkInBuddy, type BuddyEvent, type BuddyState, type BuddyView} from '@/features/buddies/api';
import {asMemberEvent, buddyAlerts, buddyNext} from '@/features/buddies/buddy';
import {longDay, timeOnly} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import './buddies.css';

/**
 * Home's buddy card (T27), under the scoreboard: your buddy's points and pace, attendance rate and next useful events,
 * with a "Check in" button. It turns amber, with the reasons in words, when they fall behind pace or under the
 * officers' attendance line. Shown only with a buddy; nothing while buddies are switched off.
 */
export function BuddyCard({semester}: {semester: string}) {
  const {member} = useSession();
  const state = useLiveQuery<BuddyState>(member.buddies ? buddyPaths.state(semester) : null, CALM);
  const pair = state.data?.buddy;
  if (!pair) return null;
  return <BuddyDetails key={pair.pairId} pairId={pair.pairId} checkedInToday={pair.checkedInToday} onCheckedIn={state.refresh} />;
}

function BuddyDetails({pairId, checkedInToday, onCheckedIn}: {pairId: string; checkedInToday: boolean; onCheckedIn: () => void}) {
  const {data, error} = useLiveQuery<BuddyView>(buddyPaths.view(pairId), CALM);
  const toast = useToast();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const alerts = data ? buddyAlerts(data) : [];
  const first = data?.member.display_name.split(' ')[0] ?? 'your buddy';
  const done = checkedInToday || sent;

  async function checkIn() {
    setSent(true);
    setBusy(true);
    try {
      await checkInBuddy(pairId);
      toast.success(`Checked in with ${first}`);
      onCheckedIn();
    } catch (e) {
      setSent(false);
      toast.error(`Not sent. ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={'buddy-card' + (alerts.length ? ' needs-nudge' : '')} aria-labelledby="buddy-card-title">
      <SectionHeader id="buddy-card-title" title="Your buddy" icon={HeartHandshake} />
      {!data ? (
        error ? <ErrorMessage message={error} /> : <SkeletonRows count={3} label="Loading your buddy" />
      ) : (
        <>
          <ul className="card-rows">
            <Row
              leading={<Avatar member={data.member} size={44} />}
              title={data.member.display_name}
              detail={alerts.length ? alerts.join(' · ') : 'On track. Keep it going together.'}
              trailing={alerts.length ? <Badge tone="warning">Needs a nudge</Badge> : <Badge tone="success">On track</Badge>}
            />
          </ul>
          <ul className="card-rows pairs" aria-label={`${first}'s points`}>
            {Object.entries(data.categories).map(([name, s]) => (
              <Row
                key={name}
                title={name}
                trailing={
                  <>
                    {s.earned} / {s.required}
                    {s.remaining === 0 ? (
                      <span className="status success">
                        <Check size={13} aria-hidden="true" />
                        Complete
                      </span>
                    ) : (
                      <PaceBadge pace={s.pace} />
                    )}
                  </>
                }
              />
            ))}
            <Row title="Attendance this semester" trailing={data.attendancePercent === null ? 'No events yet' : `${data.attendancePercent}%`} />
          </ul>
          <NextEvents first={first} view={data} />
          <Button variant="secondary" className="buddy-check-in" disabled={busy || done} onClick={() => void checkIn()}>
            {done ? 'Checked in today' : `Check in with ${first}`}
          </Button>
        </>
      )}
    </Card>
  );
}

function NextEvents({first, view}: {first: string; view: BuddyView}) {
  const next = buddyNext(view, Date.now());
  return (
    <section className="buddy-next" aria-labelledby="buddy-next">
      <h3 id="buddy-next">Next for {first}</h3>
      {next.length === 0 ? (
        <p className="muted small">No events on the calendar yet in what they still need.</p>
      ) : (
        <ul className="card-rows">
          {next.map((e) => (
            <NextRow key={e.id} event={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function NextRow({event: e}: {event: BuddyEvent}) {
  const start = eventStart(e);
  const points = pointsLabel(asMemberEvent(e));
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
      trailing={points ? <Badge tone="success">{points}</Badge> : undefined}
    />
  );
}
