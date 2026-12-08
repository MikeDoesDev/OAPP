import {useEffect} from 'react';
import {useSession} from '@/app/session';
import {PageHeader, TabLinks} from '@/components/kit';
import {AuditTab} from '@/features/officer/AuditTab';
import {DashboardTab} from '@/features/officer/DashboardTab';
import {EventAttendance} from '@/features/officer/EventAttendance';
import {EventManager} from '@/features/officer/EventManager';
import {MemberList} from '@/features/officer/MemberList';
import {MemberPoints} from '@/features/officer/MemberPoints';
import {RequestsScreen} from '@/features/officer/RequestsScreen';
import {useRequestQueues, visibleAreas, type RequestArea} from '@/features/officer/requests';
import {RolesTab} from '@/features/officer/RolesTab';
import {ResponsibilitiesSection} from '@/features/officer/ResponsibilitiesSection';
import {Roster} from '@/features/officer/Roster';
import {LeadershipAppointment, SemesterCreator, SemesterDates, SemesterStatus} from '@/features/officer/SemesterTab';
import {SettingsTab} from '@/features/officer/SettingsTab';
import {useOfficerWaiting} from '@/features/officer/waiting';
import {matchPath, navigate} from '@/lib/router';

type OfficerTab = 'dashboard' | 'events' | 'members' | 'requests' | 'roster' | 'roles' | 'semester' | 'settings' | 'audit';

/**
 * The portal's five sections. A section with more than one screen shows a second row of links.
 * Five fits one or two rows on a phone; the ten screens underneath used to take four rows.
 */
const SECTIONS: Array<{label: string; screens: Array<[OfficerTab, string]>}> = [
  {label: 'Overview', screens: [['dashboard', 'Overview']]},
  {label: 'Events', screens: [['events', 'Events']]},
  {label: 'Member points', screens: [['members', 'Member points']]},
  {label: 'Requests', screens: [['requests', 'Requests']]},
  {label: 'Admin', screens: [['roster', 'Roster'], ['roles', 'Roles'], ['semester', 'Semester'], ['settings', 'Settings'], ['audit', 'Audit history']]},
];

const ALL_TABS = SECTIONS.flatMap((section) => section.screens.map(([id]) => id));
const ADMIN_ONLY: OfficerTab[] = ['settings', 'audit'];

/** Officer Portal. The screen and the open event or member come from the URL, e.g. /officer/members/:id. */
export function OfficerPortal({semester, path}: {semester: string; path: string}) {
  const {canAdmin, perms, isOfficer} = useSession();
  const areas = visibleAreas(perms);
  // The Requests tab shows how many decisions are waiting (only areas this officer decides), from the badge's own request.
  const decisions = useOfficerWaiting(semester, isOfficer);
  const waiting: Partial<Record<OfficerTab, number>> = {requests: decisions.count};

  // Admin-only screens, and Requests for officers who decide nothing (spec decision 15).
  const hidden: OfficerTab[] = [...(canAdmin ? [] : ADMIN_ONLY), ...(areas.length === 0 ? (['requests'] as OfficerTab[]) : [])];
  const sections = SECTIONS.map((s) => ({...s, screens: s.screens.filter(([id]) => !hidden.includes(id))})).filter((s) => s.screens.length > 0);
  const parts = path.split('/');
  const requested = parts[2] as OfficerTab | 'absences' | undefined;
  // The old Absences address (/officer/absences) is now the Absences tab of Requests.
  useEffect(() => {
    if (requested === 'absences') navigate('/officer/requests/absences', {replace: true, keepScroll: true});
  }, [requested]);
  const asTab: OfficerTab | undefined = requested === 'absences' ? 'requests' : requested;
  const tab: OfficerTab = asTab && ALL_TABS.includes(asTab) && !hidden.includes(asTab) ? asTab : 'dashboard';
  const wanted = (requested === 'absences' ? 'absences' : parts[3]) as RequestArea | undefined;
  const area: RequestArea = wanted && areas.includes(wanted) ? wanted : 'all';
  // The full queues load only on the Requests screen.
  const queues = useRequestQueues(semester, perms, isOfficer && tab === 'requests');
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
      {tab === 'requests' && <RequestsScreen area={area} queues={queues} onDecided={decisions.refresh} />}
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
