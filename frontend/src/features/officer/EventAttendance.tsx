import {typeLine} from '@/features/events/types';
import {useSession} from '@/app/session';
import {useState} from 'react';
import {Download, KeyRound, Lock, MapPin, Pencil, UserPlus} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {
  closeEvent,
  officerPaths,
  type Attendance,
  type EventAttendanceResponse,
  type MemberRow,
} from '@/features/officer/api';
import {AddAttendanceSheet, CorrectionSheet, LateSheet, PasswordSheet} from '@/features/officer/AttendanceSheets';
import {eventPhase} from '@/features/officer/EventManager';
import {RequirementPanel} from '@/features/officer/RequirementPanel';
import {CalendarEventPage} from '@/features/officer/CalendarEventPage';
import {EditEventSheet} from '@/features/officer/EditEventSheet';
import {QrModeChoice} from '@/features/officer/QrModeChoice';
import {SharePanel} from '@/features/officer/SharePanel';
import {checkInTier, exportRows, LiveStatus, useCorrections} from '@/features/officer/shared';
import {formatTime, timeOnly} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Panel = 'details' | 'password' | 'add' | null;

/** One event for officers: live attendance, QR and password, close check-in, corrections, missed attendance. */
export function EventAttendance({id, semester}: {id: string; semester: string}) {
  const live = useLiveQuery<EventAttendanceResponse>(officerPaths.eventAttendance(id), (data) => checkInTier(data?.event ? [data.event] : []));
  const members = useLiveQuery<MemberRow[]>(officerPaths.members(semester), CALM);
  const confirm = useConfirm();
  const toast = useToast();
  const correct = useCorrections();
  const {perms} = useSession();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [correction, setCorrection] = useState<Attendance | null>(null);
  const [relabel, setRelabel] = useState<Attendance | null>(null);
  const back = {to: '/officer/events', label: 'Events'};
  const data = live.data;

  /** Runs a change, shows the result as a toast, and refreshes the lists. Returns the error message, or '' on success. */
  async function run(action: () => Promise<unknown>, success: string): Promise<string> {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      live.refresh();
      members.refresh();
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    const yes = await confirm({
      title: 'Close check-in for this event?',
      body: 'Members will no longer be able to check in with the QR code. You can still add missed attendance by hand.',
      confirmLabel: 'Close check-in',
    });
    if (!yes) return;
    const error = await run(() => closeEvent(id), 'Check-in closed');
    if (error) toast.error(error);
  }

  if (!data)
    return (
      <>
        <PageHeader title="Event" back={back} />
        <LiveStatus {...live} />
        {!live.error && <SkeletonRows count={3} label="Loading attendance" />}
      </>
    );

  const event = data.event;
  const manage = perms.canEvent(event);
  if (event.kind === 'CALENDAR') return <CalendarEventPage event={event} onChanged={live.refresh} />;
  const phase = eventPhase(event);

  return (
    <>
      <PageHeader
        title={event.title}
        back={back}
        description={typeLine(event.category, `${event.points} ${event.points === 1 ? 'point' : 'points'} each`)}
        actions={
          !event.closed && manage && (
            <Button variant="outline" disabled={busy} onClick={() => void close()}>
              <Lock size={17} aria-hidden="true" />
              Close check-in
            </Button>
          )
        }
      />
      <LiveStatus {...live} />

      <section className="panel" aria-label="Event summary">
        <div className="event-summary">
          <p className="stat-number">{data.validCount}</p>
          <div>
            <p className="summary-line">
              <strong>{data.validCount} valid attendees</strong>
            </p>
            <p className="muted small">
              {formatTime(event.opens_at)} – {timeOnly(event.closes_at)} · {event.closed ? 'Closed by an officer' : 'Check-in window applies'}
            </p>
            <p className="event-tags">
              <Badge tone={phase.tone}>{phase.label}</Badge>
              <Badge tone={event.mandatory ? 'brand' : 'neutral'}>{event.mandatory ? 'Mandatory' : 'Optional'}</Badge>
              {event.password_required && <Badge>Password protected</Badge>}
              {event.late_after && <Badge>Late after {timeOnly(event.late_after)}</Badge>}
              {event.location && (
                <span className="muted small">
                  <MapPin size={13} aria-hidden="true" /> {event.location}
                </span>
              )}
            </p>
          </div>
        </div>
        {manage ? (
          <>
            <SharePanel event={event} manage>
              <Button variant="outline" onClick={() => setPanel('details')}>
                <Pencil size={16} aria-hidden="true" />
                Edit event
              </Button>
              <Button variant="outline" onClick={() => setPanel('password')}>
                <KeyRound size={16} aria-hidden="true" />
                Change event password
              </Button>
            </SharePanel>
            <QrModeChoice event={event} onChanged={live.refresh} />
          </>
        ) : (
          <p className="muted small">Your position doesn't include running {event.category ?? 'these'} events, so you can see this event but not change it.</p>
        )}
      </section>

      <RequirementPanel key={event.id} event={event} />

      <section className="panel" aria-labelledby="attendance-heading">
        <div className="section-heading">
          <h2 id="attendance-heading">Attendance</h2>
          <div className="button-row">
            {manage && <Button variant="outline" onClick={() => setPanel('add')}>
              <UserPlus size={17} aria-hidden="true" />
              Add missed attendance
            </Button>}
            {data.attendance.length > 0 && (
              <Button variant="ghost" onClick={() => exportRows('attendance', data.attendance)}>
                <Download size={16} aria-hidden="true" />
                Export CSV
              </Button>
            )}
          </div>
        </div>
        <DataTable
          label="Attendance"
          rows={data.attendance}
          rowKey={(a) => a.id}
          empty={<p className="muted">No check-ins yet. New accepted check-ins appear here automatically.</p>}
          columns={[
            {
              header: 'Member',
              primary: true,
              cell: (a) => (
                <>
                  <strong>{a.display_name}</strong>
                  <div className="small muted">{a.email}</div>
                  {a.reason && <div className="small muted">{a.reason}</div>}
                </>
              ),
            },
            {header: 'Recorded', cell: (a) => formatTime(a.recorded_at)},
            {header: 'Points', numeric: true, cell: (a) => (a.revoked ? `0 of ${a.awarded_points}` : a.awarded_points)},
            {header: 'Entry', cell: (a) => (a.source === 'officer' ? 'Officer-added' : 'Member check-in')},
            {
              header: 'Status',
              cell: (a) => (
                <span className="badge-pair">
                  <Badge tone={a.revoked ? 'warning' : 'success'}>{a.revoked ? 'Revoked' : 'Valid'}</Badge>
                  {a.late && <Badge tone="warning">Late</Badge>}
                </span>
              ),
            },
            {
              header: 'Actions',
              actions: true,
              cell: (a) => (
                <>
                  <Button variant="outline" disabled={busy || !perms.can('points_correct')} title={perms.can('points_correct') ? undefined : 'Your position doesn\'t include correcting points.'} onClick={() => setCorrection(a)}>
                    {a.revoked ? 'Restore credit' : 'Revoke credit'}
                  </Button>
                  {!a.revoked && (
                    <Button variant="ghost" disabled={busy || !manage} onClick={() => setRelabel(a)}>
                      {a.late ? 'Mark on time' : 'Mark late'}
                    </Button>
                  )}
                </>
              ),
            },
          ]}
        />
      </section>

      {panel === 'details' && (
        <EditEventSheet
          event={event}
          checkIns={data.attendance.length}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            live.refresh();
          }}
        />
      )}
      {panel === 'password' && <PasswordSheet event={event} onClose={() => setPanel(null)} run={run} />}
      {panel === 'add' && (
        <AddAttendanceSheet
          event={event}
          members={Array.isArray(members.data) ? members.data : null}
          onClose={() => setPanel(null)}
          submit={(memberId, reason) => run(() => correct(`/api/officer/events/${id}/attendance`, {memberId, semesterId: semester, reason}), 'Attendance added')}
        />
      )}
      {relabel && (
        <LateSheet
          record={relabel}
          onClose={() => setRelabel(null)}
          submit={(reason) =>
            run(() => correct(`/api/officer/attendance/${relabel.id}/late`, {late: !relabel.late, reason}), relabel.late ? 'Marked on time' : 'Marked late')
          }
        />
      )}
      {correction && (
        <CorrectionSheet
          record={correction}
          onClose={() => setCorrection(null)}
          submit={(reason) =>
            run(
              () => correct(`/api/officer/attendance/${correction.id}/status`, {revoked: !correction.revoked, reason}),
              correction.revoked ? 'Credit restored' : 'Credit revoked',
            )
          }
        />
      )}
    </>
  );
}
