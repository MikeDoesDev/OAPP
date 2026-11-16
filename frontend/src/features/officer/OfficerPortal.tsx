import {PageHeader, TabLinks} from '@/components/kit';
import {DashboardTab} from './DashboardTab';
import {AuditTab} from './AuditTab';
import {RolesTab} from './RolesTab';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {officerPaths, type AbsenceRow} from '@/features/officer/api';
import {EventAttendance} from '@/features/officer/EventAttendance';
import {EventManager} from '@/features/officer/EventManager';
import {MemberList} from '@/features/officer/MemberList';
import {MemberPoints} from '@/features/officer/MemberPoints';
import {PointRequestQueue, type QueueRequest} from '@/features/officer/PointRequestQueue';
import {Roster} from '@/features/officer/Roster';
import {LeadershipAppointment, SemesterCreator, SemesterDates, SemesterStatus} from '@/features/officer/SemesterTab';
import {SettingsTab} from '@/features/officer/SettingsTab';
import {matchPath} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type OfficerTab = 'dashboard' | 'roles' | 'audit' | 'events' | 'members' | 'roster' | 'absences' | 'requests' | 'semester' | 'settings';
const TABS: Array<[OfficerTab, string]> = [
  ['dashboard', 'Dashboard'],
  ['events', 'Events'],
  ['members', 'Member points'],
  ['roster', 'Roster'],
  ['absences', 'Absences'],
  ['requests', 'Requests'],
  ['semester', 'Semester'],
  ['settings', 'Settings'],
  ['roles', 'Roles'],
  ['audit', 'Audit history'],
];

/** Officer Portal. The section and the open event or member come from the URL, e.g. /officer/members/:id. */
export function OfficerPortal({semester, path}: {semester: string; path: string}) {
  // Both queues load here so the tabs can show how many decisions are waiting.
  const absenceQueue = useLiveQuery<AbsenceRow[]>(officerPaths.absences(semester));
  const requestQueue = useLiveQuery<QueueRequest[]>(officerPaths.pointRequests(semester));
  const absenceRows = Array.isArray(absenceQueue.data) ? absenceQueue.data : null;
  const requestRows = Array.isArray(requestQueue.data) ? requestQueue.data : null;
  const waiting: Partial<Record<OfficerTab, number>> = {
    absences: (absenceRows ?? []).filter((r) => r.status === 'PENDING').length,
    requests: (requestRows ?? []).filter((r) => r.status === 'PENDING').length,
  };

  const section = path.split('/')[2] as OfficerTab | undefined;
  const tab: OfficerTab = section && TABS.some(([id]) => id === section) ? section : 'events';
  const eventId = matchPath('/officer/events/:id', path)?.id;
  const memberId = matchPath('/officer/members/:id', path)?.id;

  // An open event or member is its own page with a back link; the section tabs stay on the list pages.
  if (eventId) return <EventAttendance key={semester + eventId} id={eventId} semester={semester} />;
  if (memberId) return <MemberPoints key={semester + memberId} id={memberId} semester={semester} />;

  return (
    <>
      <PageHeader title="Officer Portal" description="Manage events, watch attendance, and review member points." />
      {tab !== 'semester' && <SemesterDates semester={semester} onlyWhenMissing />}
      <TabLinks label="Officer sections" tabs={TABS.map(([id, label]) => ({to: '/officer/' + id, label, active: tab === id, count: waiting[id]}))} />
      {tab === 'events' && <EventManager key={semester} semester={semester} />}
      {tab === 'dashboard' && <DashboardTab key={semester} semester={semester} />}
      {tab === 'roles' && <RolesTab key={semester} semester={semester} />}
      {tab === 'audit' && <AuditTab key={semester} semester={semester} />}
      {tab === 'members' && <MemberList key={semester} semester={semester} />}
      {tab === 'roster' && <Roster />}
      {tab === 'absences' && <AbsenceQueue rows={absenceRows} error={absenceQueue.error} refresh={absenceQueue.refresh} />}
      {tab === 'requests' && <PointRequestQueue rows={requestRows} error={requestQueue.error} refresh={requestQueue.refresh} />}
      {tab === 'semester' && (
        <div className="semester-tab">
          <SemesterDates semester={semester} />
          <SemesterStatus semester={semester} />
          <LeadershipAppointment semester={semester} />
          <SemesterCreator />
        </div>
      )}
      {tab === 'settings' && <SettingsTab key={semester} semester={semester} />}
    </>
  );
}
