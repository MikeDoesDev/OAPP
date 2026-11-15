import {CalendarDays, Check, ChevronRight} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Skeleton} from '@/components/kit';
import {eventPaths, type EventsResponse} from '@/features/events/api';
import {PaceBadge, PaceBar, PaceDetail, shortDay, type Standing} from '@/features/progress/Pace';
import {PointRequestPanel} from '@/features/progress/PointRequests';
import {shortDate, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type Progress = {
  categories: Record<string, Standing>;
  semester?: {startsOn: string | null; endsOn: string | null};
  eligibility: string;
};

export function ProgressPage({semester, name}: {semester: string; name: string}) {
  const {data, error} = useLiveQuery<Progress>('/api/me/progress?semesterId=' + semester);
  const daysLeft = data ? Object.values(data.categories)[0]?.pace?.daysLeft : undefined;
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
                  <PaceBar standing={p} label={category + ' points'} />
                  <PaceDetail standing={p} />
                </article>
              );
            })}
          </div>
        )}
      </section>
      {error && <ErrorMessage message={error} />}
      {data && (
        <>
          <section className="panel gd-panel" aria-labelledby="gd-title">
            <div className="gd-text">
              <h2 id="gd-title">Gladiator Dash</h2>
              <p className="muted small">
                Tracked by officers for now, separately from event points. Ask an officer for your official standing.
              </p>
            </div>
            <ul className="gd-list" aria-label="Gladiator Dash requirements">
              <li>5 calls</li>
              <li>Sponsorship Blitz</li>
              <li>3 qualifying activities</li>
            </ul>
          </section>
          <NextChances semester={semester} needed={Object.entries(data.categories).filter(([, s]) => s.remaining > 0).map(([name]) => name)} />
          <PointRequestPanel semester={semester} />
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
  const live = useLiveQuery<EventsResponse>(eventPaths.list(semester));
  const events = Array.isArray(live.data?.events) ? live.data!.events : null;
  if (needed.length === 0 || !events) return null;
  const chances = events.filter((e) => (e.status === 'UPCOMING' || e.status === 'OPEN') && needed.includes(e.category)).slice(0, 3);
  return (
    <section className="panel" aria-labelledby="next-chances">
      <h2 id="next-chances">Next chances to earn points</h2>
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
                  <span className="muted small">
                    {e.category} · {shortDate(e.opens_at)}, {timeOnly(e.opens_at)}
                    {e.status === 'OPEN' ? ' · check-in open now' : ''}
                  </span>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
