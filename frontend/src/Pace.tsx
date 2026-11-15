export type PaceStatus = 'COMPLETE' | 'ON_TRACK' | 'BEHIND' | 'AT_RISK' | 'NOT_STARTED' | 'ENDED_SHORT' | 'NO_DATES';

export type Pace = {
  status: PaceStatus;
  expectedByToday: number;
  perWeekToCatchUp: number;
  daysLeft: number;
  dueOn: string | null;
};

export type Standing = {earned: number; required: number; remaining: number; pace?: Pace};

const LABELS: Record<PaceStatus, string> = {
  COMPLETE: 'Complete',
  ON_TRACK: 'On track',
  BEHIND: 'A little behind',
  AT_RISK: 'At risk',
  NOT_STARTED: 'Not started',
  ENDED_SHORT: 'Semester ended',
  NO_DATES: '',
};

const TONES: Partial<Record<PaceStatus, string>> = {
  COMPLETE: 'success',
  ON_TRACK: 'success',
  BEHIND: 'warning',
  AT_RISK: 'danger',
};

export function paceLabel(status: PaceStatus | undefined): string {
  return status ? LABELS[status] : '';
}

/** Short date like "Dec 13". Dates are calendar days, so render them without timezone shifts. */
export function shortDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
}

function points(n: number): string {
  const value = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${value} ${n === 1 ? 'point' : 'points'}`;
}

function daysText(days: number): string {
  if (days === 0) return 'due today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

/** Status pill for a pace, or nothing when there is no pace to show. */
export function PaceBadge({pace}: {pace?: Pace}) {
  if (!pace || pace.status === 'NO_DATES' || pace.status === 'COMPLETE') return null;
  const tone = TONES[pace.status];
  return <span className={'status' + (tone ? ' ' + tone : '')}>{LABELS[pace.status]}</span>;
}

/** Most requirements are a handful of points, so each point gets its own pip; larger targets use a plain bar. */
const MAX_PIPS = 12;

/** Progress as one pip per required point, with a tick where an even pace would be today. */
export function PaceBar({standing, label}: {standing: Standing; label: string}) {
  const {earned, required, pace} = standing;
  const done = Math.min(earned, required);
  const showTick = pace && (pace.status === 'ON_TRACK' || pace.status === 'BEHIND' || pace.status === 'AT_RISK');
  const tickAt = showTick && required > 0 ? Math.min(100, (pace.expectedByToday / required) * 100) : 0;
  const complete = required > 0 && earned >= required;
  return (
    <div
      className={'pace-bar' + (complete ? ' complete' : '')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={required}
      aria-valuenow={done}
      aria-valuetext={`${earned} of ${required} points`}
    >
      {required > 0 && required <= MAX_PIPS ? (
        <span className="pips" aria-hidden="true">
          {Array.from({length: required}, (_, i) => <span key={i} className={i < done ? 'pip filled' : 'pip'}/>)}
        </span>
      ) : (
        <span className="bar" aria-hidden="true"><span style={{width: `${required ? (done / required) * 100 : 0}%`}}/></span>
      )}
      {showTick && <span className="pace-tick" style={{left: `${tickAt}%`}} aria-hidden="true" title="Expected by today"/>}
    </div>
  );
}

/** One-line explanation under a category card. */
export function PaceDetail({standing}: {standing: Standing}) {
  const {remaining, pace} = standing;
  if (remaining === 0) return <p className="muted">Requirement met. Thank you for showing up.</p>;
  const needed = `${remaining} more ${remaining === 1 ? 'point' : 'points'} needed`;
  if (!pace || pace.status === 'NO_DATES') return <p className="muted">{needed}</p>;
  const due = pace.dueOn ? `Due ${shortDay(pace.dueOn)}` : '';
  switch (pace.status) {
    case 'NOT_STARTED':
      return <p className="muted">{needed} · {due}</p>;
    case 'ENDED_SHORT':
      return <p className="muted">Finished {points(remaining)} short of the requirement.</p>;
    case 'ON_TRACK':
      return <p className="muted">{needed} · {due}, {daysText(pace.daysLeft)}</p>;
    default:
      return (
        <p className="muted">
          {needed} · about {points(pace.expectedByToday)} expected by today. About {points(pace.perWeekToCatchUp)} a week
          catches you up ({daysText(pace.daysLeft)}).
        </p>
      );
  }
}
