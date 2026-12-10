import {useId, type CSSProperties} from 'react';
import {useSession} from '@/app/session';
import {CalendarRange} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, SkeletonRows} from '@/components/kit';
import {groupPaths} from '@/features/group/api';
import {glance, type GlanceCell} from '@/features/group/glanceModel';
import type {Tracker} from '@/features/group/trackerModel';
import {accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';
import {calendarDay} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/*
 * Semester at a glance (T33): a member's goals as rows and the semester's weeks as columns, like a bullet journal.
 * Shown in a teammate's sheet and on their profile, to their group only (the tracker endpoint checks that). The
 * picture is for the eye; a table underneath says the same for screen readers.
 */

const SHADE_WORDS: Record<GlanceCell['shade'], string> = {
  none: 'nothing logged',
  some: 'part of the target',
  full: 'target reached',
  future: 'not yet',
  outside: 'before the goal',
};

/** The grid itself, from a tracker the server has already limited to what the viewer may see. */
export function SemesterGlance({tracker, name}: {tracker: Pick<Tracker, 'startsOn' | 'endsOn' | 'today' | 'goals'>; name: string}) {
  const captionId = useId();
  const grid = glance(tracker);
  const range = `${calendarDay(tracker.startsOn, {month: 'short'})} to ${calendarDay(tracker.endsOn, {month: 'short'})}`;
  return (
    <figure className="glance" aria-labelledby={captionId}>
      <figcaption id={captionId} className="muted small">
        {name}'s semester, week by week ({range}). Filled: the week's target reached. Ring: part of it. Outlined: this week.
      </figcaption>
      <div className="glance-grid" aria-hidden="true" data-testid="glance-grid" style={{'--weeks': grid.columns.length} as CSSProperties}>
        {grid.columns.map((c) => (
          <span key={c.weekOf} className="grid-month">
            {c.month}
          </span>
        ))}
        {grid.rows.map((row) => (
          <div key={row.id} className="glance-row accented" style={accentStyle(row.color)}>
            <span className="glance-label" title={row.title}>
              {row.emoji ? <span className="glance-emoji">{row.emoji}</span> : <span className="glance-swatch" />}
              <span className="glance-title">{row.title}</span>
            </span>
            {row.cells.map((cell) => (
              <span key={cell.weekOf} className={'glance-cell ' + cell.shade + (cell.current ? ' current' : '')} data-shade={cell.shade} />
            ))}
          </div>
        ))}
      </div>
      {/* A table ignores the 1 px box that hides it, so the wrapper is what's hidden. */}
      <div className="sr-only">
        <table>
          <caption>{name}'s goals this semester</caption>
          <thead>
            <tr>
              <th scope="col">Goal</th>
              <th scope="col">Weeks</th>
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row) => {
              const thisWeek = row.cells.find((c) => c.current);
              return (
                <tr key={row.id}>
                  <th scope="row">{row.title}</th>
                  <td>
                    {row.summary}
                    {thisWeek && thisWeek.shade !== 'outside' ? `; this week: ${SHADE_WORDS[thisWeek.shade]}` : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** A teammate's glance in their sheet, loaded from their tracker (the same request as the This week tab's cards). */
export function MemberGlance({semester, member, name}: {semester: string; member: string; name: string}) {
  const live = useLiveQuery<Tracker>(groupPaths.tracker(semester, member), CALM);
  const tracker = live.data && Array.isArray(live.data.goals) ? live.data : null;
  if (live.error) return <ErrorMessage message={live.error} />;
  if (!tracker) return <SkeletonRows count={2} label={`Loading ${name}'s semester`} />;
  if (tracker.goals.length === 0) {
    return (
      <EmptyState icon={CalendarRange} title="No goals yet">
        When {name} shares a goal with the group, their semester shows up here.
      </EmptyState>
    );
  }
  return <SemesterGlance tracker={tracker} name={name} />;
}

/**
 * The Semester section of someone else's profile (T26): their glance for the semester you have open, only when you
 * are both in the same group that semester. Alumni never ask (D6d), your own profile never shows it, and anyone else
 * gets 403 or 404 from the server, so the section simply isn't there.
 */
export function ProfileGlance({member, name, self}: {member: string; name: string; self: boolean}) {
  const {member: viewer, semester} = useSession();
  if (self || viewer.alumnus || !semester) return null;
  return <ProfileGlanceSection semester={semester} member={member} name={name} />;
}

function ProfileGlanceSection({semester, member, name}: {semester: string; member: string; name: string}) {
  const headingId = useId();
  const live = useLiveQuery<Tracker>(groupPaths.tracker(semester, member), CALM);
  const tracker = live.data && Array.isArray(live.data.goals) && !live.error ? live.data : null;
  if (!tracker || tracker.goals.length === 0) return null;
  return (
    <section className="profile-glance" aria-labelledby={headingId}>
      <h3 id={headingId} className="profile-subhead">
        Semester <span className="muted small">· only your group sees this</span>
      </h3>
      <SemesterGlance tracker={tracker} name={name} />
    </section>
  );
}
