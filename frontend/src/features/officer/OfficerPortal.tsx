import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {EventAttendance} from '@/features/officer/EventAttendance';
import {EventManager} from '@/features/officer/EventManager';
import {MemberList} from '@/features/officer/MemberList';
import {MemberPoints} from '@/features/officer/MemberPoints';
import {PointRequestQueue, type QueueRequest} from '@/features/officer/PointRequestQueue';
import {Roster} from '@/features/officer/Roster';
import {LeadershipAppointment, SemesterCreator, SemesterDates} from '@/features/officer/SemesterTab';
import type {AbsenceRow} from '@/features/officer/types';
import {Link, matchPath} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type OfficerTab = 'events' | 'members' | 'roster' | 'absences' | 'requests' | 'semester';
const TAB_IDS: OfficerTab[] = ['events', 'members', 'roster', 'absences', 'requests', 'semester'];

/** Officer Portal. The section and the open event or member come from the URL, e.g. /officer/members/:id. */
export function OfficerPortal({semester, path}: {semester: string; path: string}) {
  const absenceQueue = useLiveQuery<AbsenceRow[]>('/api/officer/absences?semesterId=' + semester);
  const absenceRows = Array.isArray(absenceQueue.data) ? absenceQueue.data : null;
  const pendingAbsences = (absenceRows ?? []).filter((r) => r.status === 'PENDING').length;
  const requestQueue = useLiveQuery<QueueRequest[]>('/api/officer/point-requests?semesterId=' + semester);
  const requestRows = Array.isArray(requestQueue.data) ? requestQueue.data : null;
  const pendingRequests = (requestRows ?? []).filter((r) => r.status === 'PENDING').length;
  const section = path.split('/')[2] as OfficerTab | undefined;
  const tab: OfficerTab = section && TAB_IDS.includes(section) ? section : 'events';
  const event = matchPath('/officer/events/:id', path)?.id ?? null;
  const member = matchPath('/officer/members/:id', path)?.id ?? null;
  const tabs: Array<[OfficerTab, string, number]> = [
    ['events', 'Events', 0],
    ['members', 'Member points', 0],
    ['roster', 'Roster', 0],
    ['absences', 'Absences', pendingAbsences],
    ['requests', 'Requests', pendingRequests],
    ['semester', 'Semester', 0],
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Officer Portal</h1>
          <p className="muted">Manage events, watch attendance, and review member points.</p>
        </div>
      </div>
      {tab !== 'semester' && <SemesterDates semester={semester} onlyWhenMissing />}
      <nav className="portal-tabs" aria-label="Officer sections">
        {tabs.map(([id, label, count]) => (
          <Link
            key={id}
            to={'/officer/' + id}
            className={'portal-tab' + (tab === id ? ' active' : '')}
            aria-current={tab === id ? 'page' : undefined}
          >
            {label}
            {count > 0 && <span className="count">{count}</span>}
          </Link>
        ))}
      </nav>
      {tab === 'semester' ? (
        <div className="semester-tab">
          <SemesterDates semester={semester} />
          <LeadershipAppointment semester={semester} />
          <SemesterCreator />
        </div>
      ) : tab === 'requests' ? (
        <PointRequestQueue rows={requestRows} error={requestQueue.error} refresh={requestQueue.refresh} />
      ) : tab === 'absences' ? (
        <AbsenceQueue rows={absenceRows} error={absenceQueue.error} refresh={absenceQueue.refresh} />
      ) : tab === 'roster' ? (
        <Roster />
      ) : tab === 'events' ? (
        event ? (
          <EventAttendance key={semester + event} id={event} semester={semester} />
        ) : (
          <EventManager key={semester} semester={semester} />
        )
      ) : member ? (
        <MemberPoints key={semester + member} id={member} semester={semester} />
      ) : (
        <MemberList key={semester} semester={semester} />
      )}
    </>
  );
}
