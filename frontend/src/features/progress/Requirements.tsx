import {Check, ChevronRight, Lock} from 'lucide-react';
import {Badge, Fold} from '@/components/kit';
import type {MyRequirement, RequirementStanding} from '@/features/progress/api';
import {calendarDay, datePart} from '@/lib/format';
import {Link} from '@/lib/router';

/** "You need 2 more Service and Gladiator Dash by Dec 1", or what the member already has. */
export function requirementSentence(r: Pick<MyRequirement, 'deadline' | 'deadlinePassed' | 'standing'>): string {
  const missing = r.standing.categories.filter((c) => c.short > 0).map((c) => `${c.short} more ${c.category}`);
  if (r.standing.gdRequired && !r.standing.gdComplete) missing.push('Gladiator Dash complete');
  const by = calendarDay(r.deadline);
  if (missing.length === 0) return r.deadlinePassed ? `You qualified by ${by}.` : `You qualify. Keep it up through ${by}.`;
  const list = missing.length === 1 ? missing[0] : missing.slice(0, -1).join(', ') + ' and ' + missing[missing.length - 1];
  return r.deadlinePassed ? `You didn't reach the bar by ${by}: ${list} needed.` : `You need ${list} by ${by}.`;
}

/** One row per required category: earned of required, with a small bar. */
function Bars({standing}: {standing: RequirementStanding}) {
  return (
    <ul className="req-bars">
      {standing.categories.map((c) => (
        <li key={c.category} className={c.short === 0 ? 'met' : undefined}>
          <span className="req-label">
            {c.category}
            <span className="sr-only">: {c.short === 0 ? 'met' : `${c.short} short`}</span>
          </span>
          <span className="req-bar" aria-hidden="true">
            <span style={{width: `${Math.min(100, (c.earned / c.required) * 100)}%`}} />
          </span>
          <span className="req-count">
            {Math.min(c.earned, c.required)} / {c.required}
          </span>
        </li>
      ))}
      {standing.gdRequired && (
        <li className={standing.gdComplete ? 'met' : undefined}>
          <span className="req-label">Gladiator Dash</span>
          <span className="req-gd">{standing.gdComplete ? 'Complete' : 'Not complete yet'}</span>
        </li>
      )}
    </ul>
  );
}

function StatusBadge({r}: {r: MyRequirement}) {
  if (r.standing.qualifies)
    return (
      <Badge tone="success" icon={Check}>
        You qualify
      </Badge>
    );
  return <Badge tone={r.deadlinePassed ? 'danger' : 'warning'}>{r.deadlinePassed ? "Didn't qualify" : 'Not yet'}</Badge>;
}

/**
 * Progress: every restricted event this semester with where the member stands. Hidden when there are none,
 * so a semester without restricted events looks exactly as before.
 */
export function RequirementsSection({items}: {items: MyRequirement[]}) {
  if (items.length === 0) return null;
  const met = items.filter((r) => r.standing.qualifies).length;
  const next = items.find((r) => !r.standing.qualifies);
  return (
    <Fold
      title="Requirements"
      summary={
        <>
          {met} of {items.length} met
          {next ? ` · next: ${next.title}, ${datePart(next.opensAt, {month: 'short', day: 'numeric'})}` : ''}
        </>
      }
    >
      <p className="muted small">Some events are open only to members who reach a point bar by a deadline.</p>
      <ul className="req-list">
        {items.map((r) => (
          <li key={r.eventId}>
            <Link to={'/events/' + r.eventId} className="req-link">
              <span className="req-head">
                <span>
                  <strong>{r.title}</strong>
                  <span className="muted small"> · {datePart(r.opensAt, {month: 'short', day: 'numeric'})}</span>
                </span>
                <StatusBadge r={r} />
              </span>
              <span className="req-sentence">{requirementSentence(r)}</span>
              <Bars standing={r.standing} />
              <ChevronRight className="req-chevron" size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Fold>
  );
}

/** The event page's box: the bar, the member's standing, and whether check-in is limited. */
export function RequirementBox({r}: {r: MyRequirement}) {
  return (
    <div className={'req-box' + (r.standing.qualifies ? ' met' : '')}>
      <div className="req-head">
        <h2>
          <Lock size={16} aria-hidden="true" /> Point requirement
        </h2>
        <StatusBadge r={r} />
      </div>
      <p>{requirementSentence(r)}</p>
      {r.note && <p className="muted small">{r.note}</p>}
      <Bars standing={r.standing} />
      <p className="muted small">
        Points count when their event happened by {calendarDay(r.deadline)}.
        {r.blockCheckIn ? ' Check-in is limited to members who reach the bar.' : ''}
      </p>
    </div>
  );
}
