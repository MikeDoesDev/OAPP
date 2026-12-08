import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, Section, SkeletonRows} from '@/components/kit';
import {formatTime} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {Trophy} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {StorageMeter} from './SettingsTab';
import {toolsPaths, type Dashboard} from './toolsApi';

export function DashboardTab({semester}: {semester: string}) {
  const live = useLiveQuery<Dashboard>(toolsPaths.dashboard(semester), CALM);
  const data = live.data?.atRisk ? live.data : null;
  const leadership = useLiveQuery<{manager: boolean}>('/api/leadership/' + semester + '/access', ONCE);
  return (
    <div className="officer-dashboard">
      {leadership.data?.manager && (
        <section className="panel leadership-shortcut" aria-labelledby="leadership-shortcut">
          <div>
            <h2 id="leadership-shortcut" className="small-heading">
              Groups and challenges
            </h2>
            <p className="muted small">You're a Leadership Officer: publish this week's challenge, manage groups and review entries.</p>
          </div>
          <Button asChild>
            <Link to="/group/portal">
              <Trophy size={17} aria-hidden="true" />
              Open the Leadership Portal
            </Link>
          </Button>
        </section>
      )}
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={4} label="Loading weekly summary" />}
      {data && (
        <>
          <section aria-labelledby="decisions-waiting">
            <h2 id="decisions-waiting" className="list-heading">
              Decisions waiting
            </h2>
            <ul className="stat-tiles">
              <StatTile to="/officer/requests" count={data.pendingRequests} one="point request" many="point requests" />
              <StatTile to="/officer/absences" count={data.pendingAbsences} one="absence request" many="absence requests" />
              <StatTile to="/officer/roster" count={data.pendingJoins} one="request to join" many="requests to join" />
            </ul>
          </section>
          <Section title={`At-risk members (${data.atRisk.length})`}>
            <p className="muted small">Uses semester pace in any point category. Set semester dates to enable pace.</p>
            {data.atRisk.length ? (
              <ul className="entry-log">
                {data.atRisk.map((m) => (
                  <li key={m.id}>
                    <Link to={`/officer/members/${m.id}`}>{m.display_name}</Link>
                    <span className="muted"> · {m.unexcused} unexcused</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No members flagged at risk" />
            )}
          </Section>
          <Section title="Mandatory events · next 7 days">
            {data.upcoming.length ? (
              <ul className="entry-log">
                {data.upcoming.map((e) => (
                  <li key={e.id}>
                    <Link to={`/officer/events/${e.id}`}>{e.title}</Link>
                    <p className="small muted">
                      {formatTime(e.opens_at)}
                      {e.location ? ` · ${e.location}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No upcoming mandatory events this week" />
            )}
          </Section>
          <Section title="Last completed event">
            {data.lastEvent ? (
              <p>
                <Link to={`/officer/events/${data.lastEvent.id}`}>{data.lastEvent.title}</Link> · {data.lastEvent.attended} valid attendees
              </p>
            ) : (
              <EmptyState title="No completed events yet" />
            )}
          </Section>
          <StorageMeter compact />
        </>
      )}
    </div>
  );
}

/** A big number that links to the queue it counts. Zero reads as "nothing waiting", not as an alarm. */
function StatTile({to, count, one, many}: {to: string; count: number; one: string; many: string}) {
  return (
    <li>
      <Link to={to} className={count > 0 ? 'stat-tile waiting' : 'stat-tile'}>
        <span className="stat-number">{count}</span>
        <span className="stat-label">{count === 1 ? one : many}</span>
      </Link>
    </li>
  );
}
