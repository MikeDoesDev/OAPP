import {useState} from 'react';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {EventAttendance} from '@/features/officer/EventAttendance';
import {EventManager} from '@/features/officer/EventManager';
import {MemberList} from '@/features/officer/MemberList';
import {MemberPoints} from '@/features/officer/MemberPoints';
import {PointRequestQueue, type QueueRequest} from '@/features/officer/PointRequestQueue';
import {Roster} from '@/features/officer/Roster';
import {LeadershipAppointment, SemesterCreator, SemesterDates} from '@/features/officer/SemesterTab';
import type {AbsenceRow} from '@/features/officer/types';
import {useLiveQuery} from '@/lib/useLiveQuery';

type OfficerTab = 'events' | 'members' | 'roster' | 'absences' | 'requests' | 'semester';
export function OfficerPortal({semester}: {semester: string}) {
  const absenceQueue = useLiveQuery<AbsenceRow[]>('/api/officer/absences?semesterId=' + semester);
  const absenceRows = Array.isArray(absenceQueue.data) ? absenceQueue.data : null;
  const pendingAbsences = (absenceRows ?? []).filter((r) => r.status === 'PENDING').length;
  const requestQueue = useLiveQuery<QueueRequest[]>('/api/officer/point-requests?semesterId=' + semester);
  const requestRows = Array.isArray(requestQueue.data) ? requestQueue.data : null;
  const pendingRequests = (requestRows ?? []).filter((r) => r.status === 'PENDING').length;
  const [tab, setTab] = useState<OfficerTab>('events'),
    [event, setEvent] = useState<string | null>(null),
    [member, setMember] = useState<string | null>(null);
  const tabs: Array<[OfficerTab, string, number]> = [
    ['events', 'Events', 0],
    ['members', 'Member points', 0],
    ['roster', 'Roster', 0],
    ['absences', 'Absences', pendingAbsences],
    ['requests', 'Requests', pendingRequests],
    ['semester', 'Semester', 0],
  ];
  function open(id: OfficerTab) {
    setTab(id);
    if (id === 'events') setEvent(null);
    if (id === 'members') setMember(null);
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Officer Portal</h1>
          <p className="muted">Manage events, watch attendance, and review member points.</p>
        </div>
      </div>
      {tab !== 'semester' && <SemesterDates semester={semester} onlyWhenMissing />}
      <div className="portal-tabs" role="group" aria-label="Officer sections">
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            className={'portal-tab' + (tab === id ? ' active' : '')}
            aria-pressed={tab === id}
            onClick={() => open(id)}
          >
            {label}
            {count > 0 && <span className="count">{count}</span>}
          </button>
        ))}
      </div>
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
          <EventAttendance key={semester + event} id={event} semester={semester} back={() => setEvent(null)} />
        ) : (
          <EventManager key={semester} semester={semester} select={setEvent} />
        )
      ) : member ? (
        <MemberPoints key={semester + member} id={member} semester={semester} back={() => setMember(null)} />
      ) : (
        <MemberList key={semester} semester={semester} select={setMember} />
      )}
    </>
  );
}
