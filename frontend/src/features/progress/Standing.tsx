import {useState, type ReactNode} from 'react';
import {Check, ChevronRight, CircleDashed} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {Badge} from '@/components/kit';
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
 * Gladiator Dash checklist. Shown to the member on My progress and to officers on the member page,
 * so both read exactly the same record. `action` is the officer's "Update" button.
 */
export function GladiatorDashCard({gd, action, own = true}: {gd: GdStatus; action?: ReactNode; own?: boolean}) {
  const callsLeft = Math.max(0, gd.callsRequired - gd.calls);
  const activitiesLeft = Math.max(0, gd.activitiesRequired - gd.activitiesDone);
  const doneNames = gd.activities.filter((a) => a.done).map((a) => a.name);
  const openNames = gd.activities.filter((a) => !a.done && a.active).map((a) => a.name);
  const [open, setOpen] = useState(false);
  return (
    <section className={'panel gd-card' + (own ? ' gd-card-opens' : '')} aria-labelledby="gd-title">
      {own && (
        // On your own Progress page the whole card opens the details (mobile-ux-plan item 5).
        <button type="button" className="card-open gd-open" onClick={() => setOpen(true)}>
          <span className="sr-only">Gladiator Dash: {gd.complete ? 'complete' : 'in progress'}. See what each part means</span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Gladiator Dash" description="Separate from event points. Officers record each part.">
          <dl className="gd-details">
            <dt>Calls · {gd.calls} of {gd.callsRequired}</dt>
            <dd>{callsLeft === 0 ? 'All calls made.' : `${callsLeft} more ${callsLeft === 1 ? 'call' : 'calls'} to go. Tell an officer after each one so they can record it.`}</dd>
            <dt>Sponsorship Blitz · {gd.blitz ? 'done' : 'not yet'}</dt>
            <dd>Everyone takes part in the Blitz. An officer marks it once you have.</dd>
            <dt>Qualifying activities · {gd.activitiesDone} of {gd.activitiesRequired}</dt>
            <dd>
              {gd.activities.filter((a) => a.active || a.done).length === 0 ? (
                "Officers haven't posted this semester's activity list yet."
              ) : (
                <ul className="gd-activity-list">
                  {gd.activities.filter((a) => a.active || a.done).map((a) => (
                    <li key={a.id}>
                      {a.done ? <Badge tone="success" icon={Check}>Done</Badge> : <Badge>Available</Badge>} {a.name}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </dl>
          <p className="muted small">Something missing? Tell an officer; they record Gladiator Dash.</p>
        </Sheet>
      )}
      <div className="section-heading">
        <h2 id="gd-title">Gladiator Dash</h2>
        <span className="button-row">
          {gd.complete ? <Badge tone="success" icon={Check}>Complete</Badge> : <Badge>In progress</Badge>}
          {action}
        </span>
      </div>
      {own ? (
        // On Progress the card is one line; the sheet has each part (mobile-ux-plan item 10).
        <p className="gd-summary">
          Calls {gd.calls} of {gd.callsRequired} · Blitz {gd.blitz ? 'done' : 'not yet'} · Activities {gd.activitiesDone} of {gd.activitiesRequired}
        </p>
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
      )}
    </section>
  );
}
