import {CalendarDays, ClipboardList, History} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Badge, CardChip, EmptyState, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {eventPaths, type AttendanceRecord, type PointChange} from '@/features/events/api';
import {ChangeHistory} from '@/features/events/ChangeHistory';
import {DateTile} from '@/features/events/EventList';
import {PointRequestPanel} from '@/features/events/PointRequests';
import {PointsReview} from '@/features/onboarding/GettingStarted';
import {monthLabel, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/** Newest month first; within a month, newest record first. */
function groupByMonth(rows: AttendanceRecord[]): Array<[string, AttendanceRecord[]]> {
  // My record shares the Progress page now, so one incomplete row must never break the whole page.
  const sorted = rows.filter((r) => typeof r?.recorded_at === 'string').sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  const map = new Map<string, AttendanceRecord[]>();
  for (const r of sorted) {
    const key = monthLabel(r.recorded_at);
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  return [...map.entries()];
}

/** My attendance: every recorded check-in as a timeline by month, a semester recap, and officer corrections. */
export function MyRecord({semester}: {semester: string}) {
  const live = useLiveQuery<AttendanceRecord[]>(eventPaths.attendance(semester), CALM);
  const changes = useLiveQuery<PointChange[]>(eventPaths.changes(semester), CALM);
  const rows = Array.isArray(live.data) ? live.data : null;
  const valid = rows?.filter((r) => !r.revoked) ?? [];
  const eventPoints = valid.reduce((n, r) => n + r.awarded_points, 0);
  const adjustments = (Array.isArray(changes.data) ? changes.data : []).filter((c) => c.action === 'POINT_ADJUSTMENT').reduce((n, c) => n + c.delta, 0);

  return (
    <section id="my-record" aria-labelledby="my-record-title" className="my-record">
      <h2 id="my-record-title" className="my-record-title">My record</h2>
      <p className="muted small">Request points, follow your requests, and see every check-in and correction.</p>
      {live.error && <ErrorMessage message={live.error} />}
      {rows === null && !live.error && <SkeletonRows count={4} label="Loading attendance" />}

      {rows && rows.length > 0 && (
          <section className="recap" aria-label="Semester recap">
            <div>
              <p className="stat-number">{valid.length}</p>
              <p className="muted small">{valid.length === 1 ? 'event attended' : 'events attended'}</p>
            </div>
            <div>
              <p className="stat-number">{eventPoints}</p>
              <p className="muted small">event {eventPoints === 1 ? 'point' : 'points'}</p>
            </div>
            <div>
              <p className="stat-number">
                {adjustments > 0 ? '+' : ''}
                {adjustments}
              </p>
              <p className="muted small">from officer adjustments</p>
            </div>
          </section>
      )}

      <PointRequestPanel semester={semester} />

      {rows && rows.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title="Your first event starts here"
          action={
            <Button asChild>
              <Link to="/events">
                <CalendarDays size={17} aria-hidden="true" />
                See upcoming events
              </Link>
            </Button>
          }
        >
          Scan the QR code at an event and confirm your attendance. Accepted credit will appear here.
        </EmptyState>
      )}

      {rows && rows.length > 0 && (
        <>
          {groupByMonth(rows).map(([month, list]) => (
            <section className="panel timeline-month" key={month} aria-labelledby={'month-' + month.replace(' ', '-')}>
              <div className="card-head">
                <CardChip id={'month-' + month.replace(' ', '-')} icon={CalendarDays}>
                  {month}
                </CardChip>
              </div>
              <ol className="timeline">
                {list.map((r) => (
                  <li key={r.id} className={'timeline-item' + (r.revoked ? ' revoked' : '')}>
                    <DateTile iso={r.recorded_at} />
                    <div className="timeline-body">
                      <p className="event-title">{r.title}</p>
                      <p className="muted small">
                        {r.category ?? 'Attendance'} · {timeOnly(r.recorded_at)} · {r.source === 'officer' ? 'Added by an officer' : 'Checked in'}
                      </p>
                      {r.reason && <p className="muted small">{r.reason}</p>}
                    </div>
                    <div className="timeline-points">
                      {r.late && !r.revoked && <Badge tone="warning">Late</Badge>}
                      {r.revoked ? (
                        <Badge tone="warning">Credit removed</Badge>
                      ) : (
                        <span className="points-earned" aria-label={points(r.awarded_points) + ' earned'}>
                          +{r.awarded_points}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </>
      )}

      {rows && <PointsReview semester={semester} />}

      <Section title="Point corrections" icon={History}>
        <p className="card-lede">Changes officers made by hand, with the reason. They are already included in My progress.</p>
        {changes.error && <ErrorMessage message={changes.error} />}
        {changes.data ? <ChangeHistory changes={Array.isArray(changes.data) ? changes.data : []} /> : !changes.error && <SkeletonRows count={1} label="Loading corrections" />}
      </Section>
    </section>
  );
}
