import type {ReactNode} from 'react';
import {Check, CircleDashed, Swords} from 'lucide-react';
import {Badge, CardChip} from '@/components/kit';
import {GdOwnRows} from '@/features/gd/GdOwnRows';
import type {GdStatus} from '@/features/progress/api';

/** One line of a checklist: a green check when done, a dashed ring (pending, not a checkbox) when not. Never color alone. */
function CheckRow({done, title, detail}: {done: boolean; title: string; detail: ReactNode}) {
  return (
    <li className={done ? 'card-row done' : 'card-row'}>
      <span className={done ? 'row-icon success' : 'row-icon quiet'} aria-hidden="true">
        {done ? <Check size={17} /> : <CircleDashed size={17} />}
      </span>
      <span className="row-body">
        <strong className="row-title">{title}</strong>
        <span className="row-note">{detail}</span>
        <span className="sr-only">{done ? 'Done' : 'Not done yet'}</span>
      </span>
    </li>
  );
}

/**
 * Gladiator Dash checklist. On your own Progress page each row has its request button and your requests (spec
 * decision 8); on the officer member page it's read-only, with the officer's Update button as `action`.
 */
export function GladiatorDashCard({gd, action, own = true}: {gd: GdStatus; action?: ReactNode; own?: boolean}) {
  const callsLeft = Math.max(0, gd.callsRequired - gd.calls);
  const doneNames = gd.activities.map((a) => a.name);
  return (
    <section className="panel gd-card" aria-labelledby="gd-title">
      <div className="card-head">
        <CardChip id="gd-title" icon={Swords}>
          Gladiator Dash
        </CardChip>
        <span className="card-head-end">
          {gd.complete ? <Badge tone="success" icon={Check}>Complete</Badge> : <Badge>In progress</Badge>}
          {action}
        </span>
      </div>
      {own ? (
        <GdOwnRows gd={gd} />
      ) : (
        <ul className="card-rows">
          <CheckRow
            done={gd.calls >= gd.callsRequired}
            title={`Calls: ${gd.calls} of ${gd.callsRequired}`}
            detail={callsLeft === 0 ? 'All calls made.' : `${callsLeft} more ${callsLeft === 1 ? 'call' : 'calls'} to go.`}
          />
          <CheckRow done={gd.blitz} title="Sponsorship Blitz" detail={gd.blitz ? 'Completed.' : 'Not completed yet.'} />
          <CheckRow
            done={gd.activitiesDone >= gd.activitiesRequired}
            title={`Qualifying activities: ${gd.activitiesDone} of ${gd.activitiesRequired}`}
            detail={doneNames.length > 0 ? <>Done: {doneNames.join(', ')}.</> : 'None yet.'}
          />
        </ul>
      )}
    </section>
  );
}
