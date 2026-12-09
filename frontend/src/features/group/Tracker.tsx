import {useId, useRef, useState, type CSSProperties} from 'react';
import {Archive, Check, ChevronLeft, ChevronRight, Lock, Pencil, Plus, RotateCcw, Target} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Badge, EmptyState, Segmented, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {groupPaths} from '@/features/group/api';
import {WeekMeter} from '@/features/group/GoalCard';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {dueChip, goalFraction, goalProgressText, quickLog} from '@/features/group/goalModel';
import {
  cardFromTracker,
  checkInMark,
  gridLabel,
  monthRows,
  semesterColumns,
  shiftMonth,
  startMonth,
  streakText,
  termMonths,
  weekNote,
  weekResult,
  type CardGoal,
  type Tracker,
  type TrackerView,
} from '@/features/group/trackerModel';
import {accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';
import {calendarDay, todayCentral} from '@/lib/format';
import {useStored} from '@/lib/stored';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/*
 * The goal tracker (T32): each goal as a card in its color, filling up over the semester. A Day | Month | Semester
 * switch sets how much time every card shows. Your own cards check in; a teammate's are read-only.
 */

const VIEWS: Array<{value: TrackerView; label: string}> = [
  {value: 'day', label: 'Day'},
  {value: 'month', label: 'Month'},
  {value: 'semester', label: 'Semester'},
];

/** The view chosen last on this device; Semester to start, the reference's look. */
export function useTrackerView(): [TrackerView, (view: TrackerView) => void] {
  const [stored, setView] = useStored<string>('goal-tracker-view', 'semester');
  const view = VIEWS.some((v) => v.value === stored) ? (stored as TrackerView) : 'semester';
  return [view, setView];
}

/** The switch at the top of the goals: how much time every card shows. */
export function TrackerSwitch({view, onChange}: {view: TrackerView; onChange: (view: TrackerView) => void}) {
  return (
    <div className="tracker-switch">
      <Segmented label="Show goals by" value={view} options={VIEWS} onChange={onChange} />
    </div>
  );
}

/** Steps the Month view through the semester's months; every card follows. */
export function MonthStepper({tracker, month, onChange}: {tracker: Pick<Tracker, 'startsOn' | 'endsOn'>; month: string; onChange: (month: string) => void}) {
  const months = termMonths(tracker.startsOn, tracker.endsOn);
  const at = months.indexOf(month);
  return (
    <div className="month-nav tracker-month">
      <Button variant="secondary" className="icon-button" aria-label="Previous month" disabled={at <= 0} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={18} aria-hidden="true" />
      </Button>
      <h3 aria-live="polite">{calendarDay(month + '-01', {month: 'long', year: 'numeric'})}</h3>
      <Button variant="secondary" className="icon-button" aria-label="Next month" disabled={at === -1 || at >= months.length - 1} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={18} aria-hidden="true" />
      </Button>
    </div>
  );
}

/** The month the Month view shows, starting on this one (or the semester's nearest once the tracker has answered). */
export function useTrackerMonth(tracker: Tracker | null, today: string): [string, (month: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked ?? (tracker ? startMonth(tracker.startsOn, tracker.endsOn, tracker.today) : today.slice(0, 7));
  return [month, setPicked];
}

/** Days filled since the card first showed its grid: those pop in (200 ms, none with reduced motion). */
function useNewDays(days: Record<string, unknown>, ready: boolean): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null && ready) seen.current = new Set(Object.keys(days));
  return new Set(seen.current ? Object.keys(days).filter((day) => !seen.current!.has(day)) : []);
}

export type TrackerSpan = {view: TrackerView; month: string; today: string; startsOn: string; endsOn: string; ready: boolean};

function dotClass(goal: CardGoal, day: string, inTerm: boolean, future: boolean, today: string, fresh: Set<string>): string {
  if (!inTerm) return 'dot blank';
  const shade = goal.days[day]?.shade;
  return 'dot' + (shade === 2 ? ' full' : shade === 1 ? ' some' : future ? ' future' : '') + (day === today ? ' today' : '') + (shade && fresh.has(day) ? ' pop' : '');
}

/** Weeks as columns × 7 days as rows, month initials on top: the whole semester on one card. */
function SemesterGrid({goal, span, fresh}: {goal: CardGoal; span: TrackerSpan; fresh: Set<string>}) {
  const columns = semesterColumns(span.startsOn, span.endsOn, span.today);
  // Times habits mark each week's column top: filled when the week was on target, a ring when it had some.
  const marks = goal.kind === 'HABIT' && goal.unit === 'TIMES';
  const weeks = new Map(goal.weeks.map((w) => [w.weekOf, w]));
  return (
    <div className="semester-grid" role="img" aria-label={gridLabel(goal)} style={{'--weeks': columns.length} as CSSProperties}>
      {columns.map((column) => {
        const week = weeks.get(column.weekOf);
        return (
          <div key={column.weekOf} className="semester-week">
            <span className="grid-month">{column.month}</span>
            {marks && <span className={'week-mark' + (week?.kept ? ' full' : week && week.logged > 0 ? ' some' : '')} />}
            {column.days.map((d) => (
              <span key={d.day} className={dotClass(goal, d.day, d.inTerm, d.future, span.today, fresh)} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** One month as a calendar, larger dots with the date inside, and each week's result at the row's end ("2 of 4"). */
function MonthGrid({goal, span, fresh}: {goal: CardGoal; span: TrackerSpan; fresh: Set<string>}) {
  // Weeks wholly outside the semester are left out, so a month it only starts or ends in stays short.
  const rows = monthRows(span.month, span.startsOn, span.endsOn, span.today).filter((r) => r.days.some((d) => d.inMonth && d.inTerm));
  const weeks = new Map(goal.weeks.map((w) => [w.weekOf, w]));
  const inMonth = Object.keys(goal.days).filter((day) => day.startsWith(span.month)).length;
  const monthName = calendarDay(span.month + '-01', {month: 'long'});
  const results = rows.map((r) => weeks.get(r.weekOf)).filter((w) => w && goal.kind !== 'DONE').map((w) => weekResult(w!, goal.unit)).filter(Boolean);
  const label = `${goal.title} in ${monthName}: logged on ${inMonth} ${inMonth === 1 ? 'day' : 'days'}` + (results.length ? `; by week ${results.join(', ')}` : '');
  return (
    <div className="month-grid" role="img" aria-label={label}>
      {WEEKDAYS.map((d, i) => (
        <span key={i} className="grid-weekday">
          {d}
        </span>
      ))}
      <span />
      {rows.map((row) => {
        const week = weeks.get(row.weekOf);
        return [
          ...row.days.map((d) => (
            <span key={d.day} className={d.inMonth ? dotClass(goal, d.day, d.inTerm, d.future, span.today, fresh) : 'dot blank'}>
              {d.inMonth && d.inTerm ? Number(d.day.slice(8)) : ''}
            </span>
          )),
          <span key={row.weekOf + '-result'} className={'week-result' + (week?.kept ? ' kept' : '')}>
            {week && goal.kind !== 'DONE' ? weekResult(week, goal.unit) : ''}
          </span>,
        ];
      })}
    </div>
  );
}

/** This week in small type under a grid: the T29 boxes or bar, and the words. */
function WeekLine({goal}: {goal: CardGoal}) {
  return (
    <div className="tracker-week">
      {goal.kind === 'HABIT' && goal.target !== null && !goal.completed_at && (
        <WeekMeter logged={goal.week_progress} target={goal.target} unit={goal.unit} label={'This week on ' + goal.title} small />
      )}
      <span className="muted small">{goalProgressText(goal)}</span>
    </div>
  );
}

/** Day: the fastest way through "did I do it today?": this week's boxes or bar, the numbers and the deadline. */
function DayBody({goal}: {goal: CardGoal}) {
  const fraction = goalFraction(goal);
  return (
    <>
      <p className="goal-progress">{goalProgressText(goal)}</p>
      {goal.kind === 'HABIT' && goal.target !== null && !goal.completed_at ? (
        <WeekMeter logged={goal.week_progress} target={goal.target} unit={goal.unit} label={'This week on ' + goal.title} />
      ) : (
        fraction !== null && <progress className="goal-bar" value={fraction} max={1} aria-label={'Progress on ' + goal.title} />
      )}
    </>
  );
}

export type CheckIn = {
  /** Logs the unit's one-tap amount (or marks a "do it once" goal done). */
  onCheckIn: () => void;
  /** A long press: the Log more sheet. */
  onLogMore: () => void;
};

/** How long a press on Check-in opens Log more instead. */
const LONG_PRESS = 500;

/** The square Check-in button in the goal's color: a tick once today is logged, the count on a Times goal checked twice. */
function CheckInButton({goal, today, actions}: {goal: CardGoal; today: string; actions: CheckIn}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const mark = checkInMark(goal, today);
  const done = goal.kind === 'DONE' && !!goal.completed_at;
  const quick = quickLog(goal.unit);
  const label = goal.kind === 'DONE' ? (done ? `${goal.title}: done` : `Mark ${goal.title} done`) : `Check in on ${goal.title}, ${quick.label}` + (mark.kind === 'count' ? `, ${mark.count} today` : mark.kind === 'tick' ? ', logged today' : '');
  const release = () => clearTimeout(timer.current);
  return (
    <button
      type="button"
      className={'check-in' + (mark.kind === 'open' ? '' : ' checked')}
      aria-label={label}
      disabled={done}
      onPointerDown={() => {
        held.current = false;
        if (goal.kind === 'DONE') return;
        timer.current = setTimeout(() => {
          held.current = true;
          actions.onLogMore();
        }, LONG_PRESS);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!held.current) actions.onCheckIn();
        held.current = false;
      }}
    >
      {mark.kind === 'count' ? <span aria-hidden="true">{mark.count}</span> : <Check size={22} strokeWidth={3} aria-hidden="true" />}
    </button>
  );
}

/**
 * One goal as a tracker card: the header (emoji, title, streak, Check-in) is the same in every view; the body shows the
 * day, the month or the semester. Tapping the card opens the goal's detail sheet.
 */
export function TrackerCard({goal, span, onOpen, checkIn}: {goal: CardGoal; span: TrackerSpan; onOpen: () => void; checkIn?: CheckIn}) {
  const titleId = useId();
  const fresh = useNewDays(goal.days, span.ready);
  const streak = streakText(goal.streak);
  const done = !!goal.completed_at;
  const due = dueChip(goal.due_on, span.today, done);
  const onlyMe = goal.visibility === 'ONLY_ME';
  return (
    <article className={'panel goal tracker-card accented' + (done ? ' goal-done' : '')} style={accentStyle(goal.color)} aria-labelledby={titleId}>
      <div className="goal-head tracker-head">
        {goal.emoji && (
          <span className="goal-emoji" aria-hidden="true">
            {goal.emoji}
          </span>
        )}
        <h3 className="goal-title" id={titleId}>
          <button type="button" className="tracker-open" onClick={onOpen}>
            {goal.title}
          </button>
        </h3>
        {streak && (
          <span className="streak-chip" title={streak.long}>
            <span aria-hidden="true">{streak.short}</span>
            <span className="sr-only">{streak.long}</span>
          </span>
        )}
        {checkIn && <CheckInButton goal={goal} today={span.today} actions={checkIn} />}
      </div>
      {(onlyMe || due || (done && goal.kind !== 'DONE')) && (
        <p className="goal-chips">
          {onlyMe && <Badge icon={Lock}>Only me</Badge>}
          {done && goal.kind !== 'DONE' && <Badge tone="success" icon={Check}>Completed</Badge>}
          {due && (due.tone === 'quiet' ? <span className="muted small">{due.label}</span> : <Badge tone={due.tone}>{due.label}</Badge>)}
        </p>
      )}
      {span.view === 'day' ? (
        <DayBody goal={goal} />
      ) : (
        <>
          {span.view === 'month' ? <MonthGrid goal={goal} span={span} fresh={fresh} /> : <SemesterGrid goal={goal} span={span} fresh={fresh} />}
          <WeekLine goal={goal} />
        </>
      )}
    </article>
  );
}

export type OwnGoalActions = {
  busy: boolean;
  onLogMore: () => void;
  onEdit: () => void;
  onComplete: (on: boolean) => void;
  onArchive: () => void;
};

/**
 * A goal's detail sheet: the numbers, every week so far (My month's view of it: "2 of 4", never "failed") and photos.
 * On your own goal: Log more, edit, complete or reopen, and archive.
 */
export function GoalDetailSheet({goal, onClose, own}: {goal: CardGoal; onClose: () => void; own?: OwnGoalActions}) {
  const done = !!goal.completed_at;
  const weeks = [...goal.weeks].reverse().filter((w) => w.logged !== 0 || !w.inProgress);
  return (
    <Sheet open onClose={onClose} title={(goal.emoji ? goal.emoji + ' ' : '') + goal.title} description={goalProgressText(goal)}>
      <div className="form-stack">
        {own && (
          <div className="goal-menu">
            {!done && goal.kind !== 'DONE' && (
              <Button variant="secondary" disabled={own.busy} onClick={own.onLogMore}>
                <Plus size={16} aria-hidden="true" />
                Log more
              </Button>
            )}
            <Button variant="quiet" onClick={own.onEdit}>
              <Pencil size={16} aria-hidden="true" />
              Edit
            </Button>
            <Button variant="quiet" disabled={own.busy} onClick={() => own.onComplete(!done)}>
              {done ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
              {done ? 'Reopen' : 'Mark complete'}
            </Button>
            <Button variant="quiet" disabled={own.busy} onClick={own.onArchive}>
              <Archive size={16} aria-hidden="true" />
              Archive
            </Button>
          </div>
        )}
        {goal.kind === 'DONE' ? (
          <p className="muted small">{done ? 'Done ' + calendarDay(goal.completed_at!) : 'Not done yet'}</p>
        ) : weeks.length > 0 ? (
          <section aria-label="Week by week">
            <h3 className="list-heading">Week by week</h3>
            <ul className="entry-log goal-weeks">
              {weeks.map((w) => (
                <li key={w.weekOf}>
                  <strong>{weekResult(w, goal.unit) || 'Nothing logged'}</strong>
                  <span className="muted small">
                    Week of {calendarDay(w.weekOf)}
                    {weekNote(w, goal.kind) && weekResult(w, goal.unit) ? ' · ' + weekNote(w, goal.kind) : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {own ? <GoalPhotos goal={goal.id} owner onlyMe={goal.visibility === 'ONLY_ME'} /> : goal.photoCount > 0 && <GoalPhotos goal={goal.id} owner={false} />}
      </div>
    </Sheet>
  );
}

/**
 * A teammate's tracker cards, read-only, with the same switch: for their week sheet (T31) and later the glance (T33).
 * The server shows only goals of the group you share, never Only me ones.
 */
export function TeammateTracker({semester, member, name}: {semester: string; member: string; name: string}) {
  const live = useLiveQuery<Tracker>(groupPaths.tracker(semester, member), CALM);
  const tracker = live.data && Array.isArray(live.data.goals) ? live.data : null;
  const [view, setView] = useTrackerView();
  const [month, setMonth] = useTrackerMonth(tracker, todayCentral());
  const [open, setOpen] = useState<string | null>(null);
  if (live.error) return <ErrorMessage message={live.error} />;
  if (!tracker) return <SkeletonRows count={2} label={`Loading ${name}'s goals`} />;
  if (tracker.goals.length === 0) {
    return (
      <EmptyState icon={Target} title="No goals yet">
        {name} hasn't shared a goal with the group yet.
      </EmptyState>
    );
  }
  const span: TrackerSpan = {view, month, today: tracker.today, startsOn: tracker.startsOn, endsOn: tracker.endsOn, ready: true};
  const cards = tracker.goals.map((g, i) => cardFromTracker(g, tracker.today, i));
  const opened = cards.find((g) => g.id === open);
  return (
    <>
      <TrackerSwitch view={view} onChange={setView} />
      {view === 'month' && <MonthStepper tracker={tracker} month={month} onChange={setMonth} />}
      <ul className="goal-list">
        {cards.map((g) => (
          <li key={g.id}>
            <TrackerCard goal={g} span={span} onOpen={() => setOpen(g.id)} />
          </li>
        ))}
      </ul>
      {opened && <GoalDetailSheet goal={opened} onClose={() => setOpen(null)} />}
    </>
  );
}

