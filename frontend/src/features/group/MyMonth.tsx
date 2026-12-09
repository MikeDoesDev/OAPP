import {useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, PageHeader, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {calendarDay, todayCentral} from '@/lib/format';
import {formatProgress, formatTally, type GoalUnit} from '@/lib/units';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {Target} from 'lucide-react';

/** partWeek: the goal was set after this week's Monday, so the week is never a miss (T29). */
type Week = {weekOf: string; logged: number; target?: number | null; onTarget?: boolean; inProgress?: boolean; partWeek?: boolean};
type MonthGoal = {
  id: string;
  title: string;
  kind: 'DONE' | 'COUNT' | 'HABIT';
  /** Amounts are stored in the unit's steps (lib/units). Missing from servers before T29: Times. */
  unit?: GoalUnit;
  emoji?: string | null;
  startedThisMonth: boolean;
  completedThisMonth?: boolean;
  status?: 'OPEN' | 'DONE_EARLIER' | 'DONE_THIS_MONTH';
  logged?: number;
  cumulative?: number;
  target?: number | null;
  weeks?: Week[];
  weeksOnTarget?: number;
  weeksCounted?: number;
};
type Month = {
  month: string;
  partial: boolean;
  daysSoFar: number;
  daysInMonth: number;
  goals: MonthGoal[];
  summary: {completed: number; habitWeeksOnTarget: number; habitWeeksCounted: number; steadiestHabit: string | null};
};

const label = (ym: string) => calendarDay(ym + '-01', {month: 'long', year: 'numeric'});
function shift(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** One habit's weeks as bars against its target, each with its numbers in words (docs/product-plan.md §7). */
function HabitWeeks({weeks, unit}: {weeks: Week[]; unit?: GoalUnit}) {
  const top = Math.max(1, ...weeks.map((w) => Math.max(w.logged, w.target ?? 0)));
  return (
    <ul className="habit-weeks" aria-label="Weeks">
      {weeks.map((w) => (
        <li key={w.weekOf} className={w.onTarget ? 'on-target' : w.inProgress ? 'in-progress' : ''}>
          <span className="habit-bar" aria-hidden="true">
            <span className="habit-fill" style={{height: `${(100 * Math.min(w.logged, top)) / top}%`}} />
            {w.target != null && <span className="habit-tick" style={{bottom: `${(100 * w.target) / top}%`}} />}
          </span>
          <span className="habit-label">
            <strong>{w.target != null ? formatProgress(w.logged, w.target, unit) : formatTally(w.logged, unit)}</strong>
            <span className="muted small">
              {calendarDay(w.weekOf)}
              {w.inProgress ? ' · this week' : w.onTarget ? ' · on target' : w.partWeek ? ' · set mid-week' : w.logged === 0 ? ' · nothing logged' : ''}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function GoalRow({g}: {g: MonthGoal}) {
  let detail: string;
  if (g.kind === 'DONE') detail = g.status === 'DONE_THIS_MONTH' ? 'Done this month' : g.status === 'DONE_EARLIER' ? 'Done earlier' : 'Not done yet';
  else if (g.kind === 'COUNT')
    detail =
      `${formatTally(g.logged ?? 0, g.unit)} logged this month · ` +
      (g.target ? `${formatProgress(g.cumulative ?? 0, g.target, g.unit)} in all` : `${formatTally(g.cumulative ?? 0, g.unit)} in all`);
  else detail = g.weeksCounted ? `${g.weeksOnTarget} of ${g.weeksCounted} weeks on target` : 'No full weeks yet';
  return (
    <li className="month-goal">
      <div className="row-with-action">
        <h3>
          {g.emoji && <span aria-hidden="true">{g.emoji} </span>}
          {g.title}
        </h3>
        <span className="muted small">{g.startedThisMonth ? 'New this month' : ''}</span>
      </div>
      <p className="small">{detail}</p>
      {g.kind === 'HABIT' && g.weeks && g.weeks.length > 0 && <HabitWeeks weeks={g.weeks} unit={g.unit} />}
    </li>
  );
}

/**
 * "My month": your own goals over one month. Only you see it. Weeks follow the habit counter (Monday to Sunday,
 * Central); nothing logged reads as "nothing logged", never as failure; there's no combined score.
 */
export function MyMonthPage() {
  const thisMonth = todayCentral().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const live = useLiveQuery<Month>(`/api/me/goals/month?month=${month}`, CALM);
  const data = live.data;
  return (
    <>
      <PageHeader title="My month" back={{to: '/group', label: 'My Group'}} description="Your goals over one month. Only you see this." />
      <div className="month-nav">
        <Button variant="secondary" className="icon-button" aria-label="Previous month" onClick={() => setMonth(shift(month, -1))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Button>
        <h2 aria-live="polite">{label(month)}</h2>
        <Button variant="secondary" className="icon-button" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </div>
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={3} label="Loading your month" />}
      {data && data.goals.length === 0 && (
        <EmptyState icon={Target} title="No goals this month">
          Goals you set in My Group show up here with how each week went.
        </EmptyState>
      )}
      {data && data.goals.length > 0 && (
        <>
          {data.partial && <p className="muted small">{label(month)} so far: {data.daysSoFar} of {data.daysInMonth} days.</p>}
          <section className="month-summary" aria-label="This month in short">
            <div className="stat-tile">
              <span className="stat-value">{data.summary.completed}</span>
              <span className="muted small">{data.summary.completed === 1 ? 'goal' : 'goals'} completed</span>
            </div>
            {data.summary.habitWeeksCounted > 0 && (
              <div className="stat-tile">
                <span className="stat-value">
                  {data.summary.habitWeeksOnTarget}
                  <small> of {data.summary.habitWeeksCounted}</small>
                </span>
                <span className="muted small">habit weeks on target</span>
              </div>
            )}
            {data.summary.steadiestHabit && (
              <div className="stat-tile">
                <span className="stat-value stat-text">{data.summary.steadiestHabit}</span>
                <span className="muted small">your steadiest habit</span>
              </div>
            )}
          </section>
          <Section title="Each goal">
            <ul className="month-goals">
              {data.goals.map((g) => <GoalRow key={g.id} g={g} />)}
            </ul>
          </Section>
        </>
      )}
    </>
  );
}
