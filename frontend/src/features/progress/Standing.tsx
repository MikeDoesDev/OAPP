import type {ReactNode} from 'react';
import {Check, CircleDashed} from 'lucide-react';
import {Badge} from '@/components/kit';
import {GdOwnRows} from '@/features/gd/GdOwnRows';
import type {GdStatus} from '@/features/progress/api';

/** One line of a checklist: a green check when done, a dashed ring (pending, not a checkbox) when not. Never color alone. */
function CheckRow({done, title, detail}: {done: boolean; title: string; detail: ReactNode}) {
  return (
    <li className={done ? 'check-row done' : 'check-row'}>
      <span className="check-mark" aria-hidden="true">
        {done ? <Check size={15} /> : <CircleDashed size={15} />}
      </span>
      <span className="check-text">
        <strong>{title}</strong>
        <span className="muted small">{detail}</span>
      </span>
      <span className="sr-only">{done ? 'Done' : 'Not done yet'}</span>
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
      <div className="section-heading">
        <h2 id="gd-title">Gladiator Dash</h2>
        <span className="button-row">
          {gd.complete ? <Badge tone="success" icon={Check}>Complete</Badge> : <Badge>In progress</Badge>}
          {action}
        </span>
      </div>
      {own ? (
        <GdOwnRows gd={gd} />
      ) : (
        <ul className="check-list">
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
