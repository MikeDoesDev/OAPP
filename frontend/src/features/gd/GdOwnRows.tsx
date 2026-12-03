import {useState, type ReactNode} from 'react';
import {Check, CircleDashed} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {GD_STATUS_LABEL, gdRequestPaths, gdRequestSummary, withdrawGdRequest, type GdKind, type GdRequest} from '@/features/gd/api';
import {GdRequestSheet} from '@/features/gd/GdRequestSheet';
import type {GdStatus} from '@/features/progress/api';
import {calendarDay, dateOnly} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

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
    <ul className="gd-request-list">
      {rows.map((r) => (
        <li key={r.id}>
          <span>
            <Badge tone={TONE[r.status]}>{GD_STATUS_LABEL[r.status]}</Badge> {gdRequestSummary(r)}, <span className="when">{calendarDay(dateOnly(r.happened_on))}</span>
            {r.status === 'DENIED' && r.decision_note && <span className="muted small"> · {r.decision_note}</span>}
          </span>
          {r.status === 'PENDING' && (
            <Button variant="ghost" disabled={busy === r.id} onClick={() => withdraw(r)}>
              Withdraw<span className="sr-only"> {gdRequestSummary(r)}</span>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function GdRow({done, title, detail, action, requests, onChange}: {
  done: boolean; title: string; detail?: ReactNode; action?: ReactNode; requests: GdRequest[]; onChange: () => void;
}) {
  return (
    <li className={done ? 'check-row gd-row done' : 'check-row gd-row'}>
      <span className="check-mark" aria-hidden="true">{done ? <Check size={15} /> : <CircleDashed size={15} />}</span>
      <span className="check-text">
        <strong>{title}</strong>
        <span className="sr-only">{done ? 'Done' : 'Not done yet'}</span>
        {detail && <span className="muted small">{detail}</span>}
        {requests.length > 0 && <MyGdRequests rows={requests} onChange={onChange} />}
      </span>
      {action && <span className="gd-row-action">{action}</span>}
    </li>
  );
}

/** The member's own Gladiator Dash rows: progress, a request button each, and their requests (spec decision 8). */
export function GdOwnRows({gd}: {gd: GdStatus}) {
  const {semester, semesterClosed} = useSession();
  const mine = useLiveQuery<GdRequest[]>(semester ? gdRequestPaths.mine(semester) : null);
  const [form, setForm] = useState<GdKind | null>(null);
  const rows = (Array.isArray(mine.data) ? mine.data : []).filter((r) => r.status !== 'WITHDRAWN');
  const of = (kind: GdKind) => rows.filter((r) => r.kind === kind);
  const ask = (kind: GdKind, label: ReactNode) =>
    semesterClosed ? undefined : <Button variant="outline" onClick={() => setForm(kind)}>{label}</Button>;
  const doneNames = gd.activities.map((a) => a.name);
  return (
    <>
      <ul className="check-list">
        <GdRow
          done={gd.calls >= gd.callsRequired}
          title={`Calls · ${gd.calls} of ${gd.callsRequired}`}
          action={ask('CALL', 'Log a call')}
          requests={of('CALL')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.blitz}
          title={`Sponsorship Blitz · ${gd.blitz ? 'done' : 'not yet'}`}
          action={gd.blitz ? undefined : ask('BLITZ', <>Request<span className="sr-only"> Sponsorship Blitz credit</span></>)}
          requests={of('BLITZ')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.activitiesDone >= gd.activitiesRequired}
          title={`Qualifying activities · ${gd.activitiesDone} of ${gd.activitiesRequired}`}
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
