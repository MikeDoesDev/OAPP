import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, Section, SkeletonRows} from '@/components/kit';
import {formatTime} from '@/lib/format';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {StorageMeter} from './SettingsTab';
import {toolsPaths, type Dashboard} from './toolsApi';

export function DashboardTab({semester}: {semester: string}) {
  const live = useLiveQuery<Dashboard>(toolsPaths.dashboard(semester));
  const data = live.data?.atRisk ? live.data : null;
  return (
    <div className="officer-dashboard">
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={4} label="Loading weekly summary" />}
      {data && (
        <>
          <Section title="Decisions waiting">
            <ul className="entry-log">
              <li>
                <Link to="/officer/absences">{data.pendingAbsences} pending absences</Link>
              </li>
              <li>
                <Link to="/officer/requests">{data.pendingRequests} pending point requests</Link>
              </li>
              <li>
                <Link to="/officer/roster">{data.pendingJoins} pending roster requests</Link>
              </li>
            </ul>
          </Section>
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
          <StorageMeter />
        </>
      )}
    </div>
  );
}
