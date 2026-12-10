import {useEffect} from 'react';
import {CalendarDays, Check} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Skeleton} from '@/components/kit';
import {eventPaths, type EventsResponse} from '@/features/events/api';
import {MyRecord} from '@/features/events/HistoryPage';
import {HomeReimbursements} from '@/features/finance/HomeReimbursements';
import {GettingStarted} from '@/features/onboarding/GettingStarted';
import {progressPaths, type MyRequirement, type Progress} from '@/features/progress/api';
import {PaceBadge, PaceBar, PaceDetail, shortDay} from '@/features/progress/Pace';
import {allComplete} from '@/features/progress/allComplete';
import {AttendanceStrip} from '@/features/progress/AttendanceStrip';
import {BuddyCard} from '@/features/buddies/BuddyCard';
import {ComingUp} from '@/features/progress/ComingUp';
import {GdScoreRow} from '@/features/progress/GdScoreRow';
import {RequirementsSection} from '@/features/progress/Requirements';
import {RecapBanner} from '@/features/recap/RecapBanner';
import {LedgerButton, NeedsAttention} from '@/features/progress/Ledger';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

export function ProgressPage({semester, name}: {semester: string; name: string}) {
  const {data, error} = useLiveQuery<Progress>(progressPaths.mine(semester), CALM);
  const requirements = useLiveQuery<MyRequirement[]>(progressPaths.requirements(semester), CALM);
  const events = useLiveQuery<EventsResponse>(eventPaths.list(semester), CALM);
  const eventList = Array.isArray(events.data?.events) ? events.data!.events : null;
  const daysLeft = data ? Object.values(data.categories)[0]?.pace?.daysLeft : undefined;
  const done = data ? allComplete(data) : false;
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
      <section className={'scoreboard' + (done ? ' all-complete' : '')} aria-labelledby="progress-title">
        <div className="scoreboard-head">
          <h1 id="progress-title">Keep showing up, {name.split(' ')[0]}.</h1>
          {done && <p className="sr-only">All requirements met this semester.</p>}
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
            {data.gd && <GdScoreRow gd={data.gd} />}
          </div>
        )}
        {data && <AttendanceStrip summary={events.data?.summary} />}
      </section>
      <BuddyCard semester={semester} />
      <RecapBanner />
      {error && <ErrorMessage message={error} />}
      {data && <NeedsAttention events={eventList} categories={data.categories} />}
      <HomeReimbursements />
      <GettingStarted semester={semester} />
      {data && (
        <>
          <RequirementsSection items={Array.isArray(requirements.data) ? requirements.data : []} />
          <ComingUp semester={semester} needed={Object.entries(data.categories).filter(([, s]) => s.remaining > 0).map(([name]) => name)} />
          <MyRecord semester={semester} />
        </>
      )}
    </>
  );
}
