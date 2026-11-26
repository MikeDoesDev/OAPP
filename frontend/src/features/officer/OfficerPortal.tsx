import {useSession} from '@/app/session';
import {PageHeader, TabLinks} from '@/components/kit';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {officerPaths, type AbsenceRow} from '@/features/officer/api';
import {AuditTab} from '@/features/officer/AuditTab';
import {DashboardTab} from '@/features/officer/DashboardTab';
import {EventAttendance} from '@/features/officer/EventAttendance';
import {EventManager} from '@/features/officer/EventManager';
import {MemberList} from '@/features/officer/MemberList';
import {MemberPoints} from '@/features/officer/MemberPoints';
import {PointRequestQueue, type QueueRequest} from '@/features/officer/PointRequestQueue';
import {RolesTab} from '@/features/officer/RolesTab';
import {ResponsibilitiesSection} from '@/features/officer/ResponsibilitiesSection';
import {Roster} from '@/features/officer/Roster';
import {LeadershipAppointment, SemesterCreator, SemesterDates, SemesterStatus} from '@/features/officer/SemesterTab';
import {SettingsTab} from '@/features/officer/SettingsTab';
import {matchPath} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type OfficerTab = 'dashboard' | 'events' | 'members' | 'requests' | 'absences' | 'roster' | 'roles' | 'semester' | 'settings' | 'audit';

/**
 * The portal's five sections. A section with more than one screen shows a second row of links.
 * Five fits one or two rows on a phone; the ten screens underneath used to take four rows.
 */
const SECTIONS: Array<{label: string; screens: Array<[OfficerTab, string]>}> = [
  {label: 'Overview', screens: [['dashboard', 'Overview']]},
  {label: 'Events', screens: [['events', 'Events']]},
  {label: 'Member points', screens: [['members', 'Member points']]},
  {label: 'Requests', screens: [['requests', 'Point requests'], ['absences', 'Absences']]},
  {label: 'Admin', screens: [['roster', 'Roster'], ['roles', 'Roles'], ['semester', 'Semester'], ['settings', 'Settings'], ['audit', 'Audit history']]},
];

const ALL_TABS = SECTIONS.flatMap((section) => section.screens.map(([id]) => id));
const ADMIN_ONLY: OfficerTab[] = ['settings', 'audit'];

/** Officer Portal. The screen and the open event or member come from the URL, e.g. /officer/members/:id. */
export function OfficerPortal({semester, path}: {semester: string; path: string}) {
  const {canAdmin} = useSession();
  // Both queues load here so the tabs can show how many decisions are waiting.
  const absenceQueue = useLiveQuery<AbsenceRow[]>(officerPaths.absences(semester));
  const requestQueue = useLiveQuery<QueueRequest[]>(officerPaths.pointRequests(semester));
  const absenceRows = Array.isArray(absenceQueue.data) ? absenceQueue.data : null;
  const requestRows = Array.isArray(requestQueue.data) ? requestQueue.data : null;
  const waiting: Partial<Record<OfficerTab, number>> = {
    absences: (absenceRows ?? []).filter((r) => r.status === 'PENDING').length,
    requests: (requestRows ?? []).filter((r) => r.status === 'PENDING').length,
  };

  const sections = canAdmin ? SECTIONS : SECTIONS.map((s) => ({...s, screens: s.screens.filter(([id]) => !ADMIN_ONLY.includes(id))}));
  const requested = path.split('/')[2] as OfficerTab | undefined;
  const tab: OfficerTab = requested && ALL_TABS.includes(requested) && (canAdmin || !ADMIN_ONLY.includes(requested)) ? requested : 'dashboard';
  const section = sections.find((s) => s.screens.some(([id]) => id === tab))!;
  const eventId = matchPath('/officer/events/:id', path)?.id;
  const memberId = matchPath('/officer/members/:id', path)?.id;

  // An open event or member is its own page with a back link; the section tabs stay on the list pages.
  if (eventId) return <EventAttendance key={semester + eventId} id={eventId} semester={semester} />;
  if (memberId) return <MemberPoints key={semester + memberId} id={memberId} semester={semester} />;

  const countFor = (screens: Array<[OfficerTab, string]>) => screens.reduce((sum, [id]) => sum + (waiting[id] ?? 0), 0);

  return (
    <>
      <PageHeader title="Officer Portal" description="Decisions waiting, events, member points and administration." />
      {tab !== 'semester' && <SemesterDates semester={semester} onlyWhenMissing />}
      <TabLinks
        label="Officer sections"
        tabs={sections.map((s) => ({to: '/officer/' + s.screens[0][0], label: s.label, active: s === section, count: countFor(s.screens)}))}
      />
      {section.screens.length > 1 && (
        <TabLinks
          label={section.label + ' screens'}
          variant="sub"
          tabs={section.screens.map(([id, label]) => ({to: '/officer/' + id, label, active: tab === id, count: waiting[id]}))}
        />
      )}
      {tab === 'dashboard' && <DashboardTab key={semester} semester={semester} />}
      {tab === 'events' && <EventManager key={semester} semester={semester} />}
      {tab === 'members' && <MemberList key={semester} semester={semester} />}
      {tab === 'requests' && <PointRequestQueue rows={requestRows} error={requestQueue.error} refresh={requestQueue.refresh} />}
      {tab === 'absences' && <AbsenceQueue rows={absenceRows} error={absenceQueue.error} refresh={absenceQueue.refresh} />}
      {tab === 'roster' && <Roster />}
      {tab === 'roles' && <RolesTab key={semester} semester={semester} />}
      {tab === 'roles' && <ResponsibilitiesSection />}
      {tab === 'semester' && (
        <div className="semester-tab">
          <SemesterDates semester={semester} />
          <SemesterStatus semester={semester} />
          <LeadershipAppointment semester={semester} />
          <SemesterCreator />
        </div>
      )}
      {tab === 'settings' && <SettingsTab key={semester} semester={semester} />}
      {tab === 'audit' && <AuditTab key={semester} semester={semester} />}
    </>
  );
}
