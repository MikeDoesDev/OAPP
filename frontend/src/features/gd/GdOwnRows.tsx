import {useState, type ReactNode} from 'react';
import {Check, ListChecks, Megaphone, Phone, type LucideIcon} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {GD_STATUS_LABEL, gdRequestPaths, gdRequestSummary, withdrawGdRequest, type GdKind, type GdRequest} from '@/features/gd/api';
import {GdRequestSheet} from '@/features/gd/GdRequestSheet';
import type {GdStatus} from '@/features/progress/api';
import {calendarDay, dateOnly} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

const TONE = {PENDING: 'warning', APPROVED: 'success', DENIED: 'danger', WITHDRAWN: 'neutral'} as const;

function MyGdRequests({rows, onChange}: {rows: GdRequest[]; onChange: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function withdraw(r: GdRequest) {
    setBusy(r.id);
    try {
      await withdrawGdRequest(r.id);
      toast.success('Request withdrawn');
      onChange();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <ul className="gd-requests" aria-label="Your requests">
      {rows.map((r) => (
        <li key={r.id}>
          <span className="gd-request-text">
            <Badge tone={TONE[r.status]}>{GD_STATUS_LABEL[r.status]}</Badge>
            <span>
              {gdRequestSummary(r)}, <span className="when">{calendarDay(dateOnly(r.happened_on))}</span>
              {r.status === 'DENIED' && r.decision_note && <span className="muted"> · {r.decision_note}</span>}
            </span>
          </span>
          {r.status === 'PENDING' && (
            <Button variant="quiet" disabled={busy === r.id} onClick={() => withdraw(r)}>
              Withdraw<span className="sr-only"> {gdRequestSummary(r)}</span>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function GdRow({done, icon: Icon, title, tag, detail, action, requests, onChange}: {
  done: boolean; icon: LucideIcon; title: string; tag: string; detail?: ReactNode; action?: ReactNode; requests: GdRequest[]; onChange: () => void;
}) {
  return (
    <li className={done ? 'card-row gd-row done' : 'card-row gd-row'}>
      <span className={done ? 'row-icon success' : 'row-icon'} aria-hidden="true">
        {done ? <Check size={17} /> : <Icon size={17} />}
      </span>
      <div className="row-body">
        <div className="row-top">
          <strong className="row-title">
            {title}
            <span className="sr-only">: {tag}. {done ? 'Done' : 'Not done yet'}</span>
          </strong>
          <span aria-hidden="true">
            <Badge tone={done ? 'success' : 'neutral'}>{tag}</Badge>
          </span>
        </div>
        {detail && <p className="row-note">{detail}</p>}
        {requests.length > 0 && <MyGdRequests rows={requests} onChange={onChange} />}
        {action}
      </div>
    </li>
  );
}

/** The member's own Gladiator Dash rows: progress, a request button each, and their requests (spec decision 8). */
export function GdOwnRows({gd}: {gd: GdStatus}) {
  const {semester, semesterClosed} = useSession();
  const mine = useLiveQuery<GdRequest[]>(semester ? gdRequestPaths.mine(semester) : null, CALM);
  const [form, setForm] = useState<GdKind | null>(null);
  const rows = (Array.isArray(mine.data) ? mine.data : []).filter((r) => r.status !== 'WITHDRAWN');
  const of = (kind: GdKind) => rows.filter((r) => r.kind === kind);
  const ask = (kind: GdKind, label: ReactNode) =>
    semesterClosed ? undefined : <Button variant="secondary" onClick={() => setForm(kind)}>{label}</Button>;
  const doneNames = gd.activities.map((a) => a.name);
  return (
    <>
      <ul className="card-rows">
        <GdRow
          done={gd.calls >= gd.callsRequired}
          icon={Phone}
          title="Calls"
          tag={`${gd.calls} of ${gd.callsRequired}`}
          action={ask('CALL', 'Log a call')}
          requests={of('CALL')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.blitz}
          icon={Megaphone}
          title="Sponsorship Blitz"
          tag={gd.blitz ? 'Done' : 'Not yet'}
          action={gd.blitz ? undefined : ask('BLITZ', <>Request<span className="sr-only"> Sponsorship Blitz credit</span></>)}
          requests={of('BLITZ')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.activitiesDone >= gd.activitiesRequired}
          icon={ListChecks}
          title="Qualifying activities"
          tag={`${gd.activitiesDone} of ${gd.activitiesRequired}`}
          detail={doneNames.length > 0 ? `Done: ${doneNames.join(', ')}.` : 'Check in at a Gladiator Dash event and it counts.'}
          action={ask('ACTIVITY', <>Request<span className="sr-only"> a qualifying activity</span></>)}
          requests={of('ACTIVITY')}
          onChange={mine.refresh}
        />
      </ul>
      {mine.error && <ErrorMessage message={mine.error} />}
      {form && semester && (
        <GdRequestSheet kind={form} semester={semester} onClose={() => setForm(null)} onSent={() => { setForm(null); mine.refresh(); }} />
      )}
    </>
  );
}
