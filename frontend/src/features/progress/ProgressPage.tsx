import {useEffect} from 'react';
import {CalendarDays, CalendarPlus, Check, ChevronRight} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Fold, Skeleton} from '@/components/kit';
import {eventPaths, type EventsResponse} from '@/features/events/api';
import {MyRecord} from '@/features/events/HistoryPage';
import {HomeReimbursements} from '@/features/finance/HomeReimbursements';
import {GettingStarted} from '@/features/onboarding/GettingStarted';
import {progressPaths, type MyRequirement, type Progress} from '@/features/progress/api';
import {PaceBadge, PaceBar, PaceDetail, shortDay} from '@/features/progress/Pace';
import {AttendanceStrip} from '@/features/progress/AttendanceStrip';
import {RequirementsSection} from '@/features/progress/Requirements';
import {RecapBanner} from '@/features/recap/RecapBanner';
import {LedgerButton, NeedsAttention} from '@/features/progress/Ledger';
import {GladiatorDashCard} from '@/features/progress/Standing';
import {shortDate, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

export function ProgressPage({semester, name}: {semester: string; name: string}) {
  const {data, error} = useLiveQuery<Progress>(progressPaths.mine(semester), CALM);
  const requirements = useLiveQuery<MyRequirement[]>(progressPaths.requirements(semester), CALM);
  const events = useLiveQuery<EventsResponse>(eventPaths.list(semester), CALM);
  const eventList = Array.isArray(events.data?.events) ? events.data!.events : null;
  const daysLeft = data ? Object.values(data.categories)[0]?.pace?.daysLeft : undefined;
  // /attendance (old links, notifications) lands here scrolled to My record.
  useEffect(() => {
    if (window.location.hash !== '#my-record') return;
    // My record renders once progress loads, which can take a while on a cold server: keep looking for up to 15 s.
    let tries = 0;
    const timer = window.setInterval(() => {
      const target = document.getElementById('my-record');
      if (target) target.scrollIntoView({block: 'start'});
      if (target || ++tries > 50) window.clearInterval(timer);
    }, 300);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <>
      <section className="scoreboard" aria-labelledby="progress-title">
        <div className="scoreboard-head">
          <h1 id="progress-title">Keep showing up, {name.split(' ')[0]}.</h1>
          {data?.semester?.endsOn ? (
            <p className="semester-due">
              <CalendarDays size={16} aria-hidden="true" />
              Semester ends {shortDay(data.semester.endsOn)}
              {daysLeft === undefined
                ? ''
                : daysLeft === 0
                  ? ' · last day'
                  : ` · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}
            </p>
          ) : (
            <p className="semester-due">Every event moves you closer.</p>
          )}
        </div>
        {!data ? (
          <div className="scoreboard-loading" role="status" aria-label="Loading your points">
            <Skeleton width="100%" height={12} />
            <Skeleton width="72%" height={12} />
            <Skeleton width="86%" height={12} />
          </div>
        ) : (
          <div className="progress-grid" aria-label="Category progress">
            {['Service', 'Brotherhood', 'Leadership'].map((category) => {
              const p = data.categories[category];
              if (!p) return null;
              return (
                <article className={'progress-card' + (p.remaining === 0 ? ' complete' : '')} key={category}>
                  <div className="card-top">
                    <h2>{category}</h2>
                    {p.remaining === 0 ? (
                      <span className="status success">
                        <Check size={14} aria-hidden="true" />
                        Complete
                      </span>
                    ) : (
                      <PaceBadge pace={p.pace} />
                    )}
                  </div>
                  <div className="point-number">
                    {p.earned}
                    <span>of {p.required} points</span>
                  </div>
                  {(data.pending?.[category] ?? 0) > 0 && (
                    <p className="pending-line">+{data.pending![category]} pending, waiting for an officer</p>
                  )}
                  <PaceBar standing={p} label={category + ' points'} />
                  <PaceDetail standing={p} />
                  <LedgerButton semester={semester} category={category} earned={p.earned} required={p.required} />
                </article>
              );
            })}
          </div>
        )}
        {data && <AttendanceStrip summary={events.data?.summary} />}
      </section>
      <RecapBanner />
      {error && <ErrorMessage message={error} />}
      {data && <NeedsAttention events={eventList} categories={data.categories} />}
      <HomeReimbursements />
      <GettingStarted semester={semester} />
      {data && (
        <>
          <RequirementsSection items={Array.isArray(requirements.data) ? requirements.data : []} />
          {data.gd && <GladiatorDashCard gd={data.gd} />}
          <NextChances semester={semester} needed={Object.entries(data.categories).filter(([, s]) => s.remaining > 0).map(([name]) => name)} />
          <MyRecord semester={semester} />
        </>
      )}
    </>
  );
}

/**
 * Connects a missing requirement to what a member can do about it: the next few events in the
 * categories they still need. Hidden once every requirement is met.
 */
function NextChances({semester, needed}: {semester: string; needed: string[]}) {
  const live = useLiveQuery<EventsResponse>(eventPaths.list(semester), CALM);
  const events = Array.isArray(live.data?.events) ? live.data!.events : null;
  if (needed.length === 0 || !events) return null;
  const chances = events.filter((e) => (e.status === 'UPCOMING' || e.status === 'OPEN') && e.category !== null && needed.includes(e.category)).slice(0, 3);
  const first = chances[0];
  return (
    <Fold
      icon={CalendarPlus}
      className="home-chances"
      title="Next chances to earn points"
      summary={
        first
          ? `+${first.points} ${first.title}, ${shortDate(first.opens_at)}${chances.length > 1 ? `, and ${chances.length - 1} more` : ''}`
          : `No ${needed.join(' or ')} events posted yet`
      }
    >
      {chances.length === 0 ? (
        <p className="muted">
          No upcoming {needed.join(' or ')} events are posted yet. Check <Link to="/events">Events</Link> again soon.
        </p>
      ) : (
        <ul className="chance-list">
          {chances.map((e) => (
            <li key={e.id}>
              <Link to={'/events/' + e.id}>
                <span className="chance-points">+{e.points}</span>
                <span className="chance-text">
                  <strong>{e.title}</strong>
                  <span className="row-meta">
                    <span>{e.category}</span>
                    <span>
                      {shortDate(e.opens_at)}, {timeOnly(e.opens_at)}
                    </span>
                    {e.status === 'OPEN' && <span>check-in open now</span>}
                  </span>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Fold>
  );
}
