import type {ReactNode} from 'react';
import {Check, Circle} from 'lucide-react';
import {Badge} from '@/components/kit';
import type {GdStatus} from '@/features/progress/api';

/** One line of a checklist: a brass check when done, an empty ring when not. Never color alone. */
function CheckRow({done, title, detail}: {done: boolean; title: string; detail: ReactNode}) {
  return (
    <li className={done ? 'check-row done' : 'check-row'}>
      <span className="check-mark" aria-hidden="true">
        {done ? <Check size={15} /> : <Circle size={15} />}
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
 * Gladiator Dash checklist. Shown to the member on My progress and to officers on the member page,
 * so both read exactly the same record. `action` is the officer's "Update" button.
 */
export function GladiatorDashCard({gd, action, own = true}: {gd: GdStatus; action?: ReactNode; own?: boolean}) {
  const callsLeft = Math.max(0, gd.callsRequired - gd.calls);
  const activitiesLeft = Math.max(0, gd.activitiesRequired - gd.activitiesDone);
  const doneNames = gd.activities.filter((a) => a.done).map((a) => a.name);
  const openNames = gd.activities.filter((a) => !a.done && a.active).map((a) => a.name);
  return (
    <section className="panel gd-card" aria-labelledby="gd-title">
      <div className="section-heading">
        <h2 id="gd-title">Gladiator Dash</h2>
        <span className="button-row">
          {gd.complete ? <Badge tone="success" icon={Check}>Complete</Badge> : <Badge>In progress</Badge>}
          {action}
        </span>
      </div>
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
          detail={
            <>
              {doneNames.length > 0 && <>Done: {doneNames.join(', ')}. </>}
              {activitiesLeft > 0 && openNames.length > 0 && <>Still available: {openNames.join(', ')}.</>}
              {activitiesLeft > 0 && openNames.length === 0 && doneNames.length === 0 && <>Officers haven't posted this semester's activity list yet.</>}
              {activitiesLeft === 0 && doneNames.length === 0 && <>None required.</>}
            </>
          }
        />
      </ul>
      {own && <p className="muted small">Officers record Gladiator Dash. It is separate from event points. If something is missing, tell an officer.</p>}
    </section>
  );
}
