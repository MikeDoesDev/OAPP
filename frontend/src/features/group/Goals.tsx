import {useCallback, useState} from 'react';
import {Copy, Plus, Target} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {EmptyState} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {
  commentOnGoal,
  copyLastWeek,
  createGoal,
  editGoal,
  groupPaths,
  hideGoal,
  removeGoal,
  type GoalHistory,
  type GroupGoal,
  type GroupHome,
} from '@/features/group/api';
import {GoalCard} from '@/features/group/GoalCard';
import {weekProgress} from '@/features/group/goalModel';
import {GOAL_IDEAS, GoalSheet, type GoalIdea} from '@/features/group/GoalSheets';
import {GroupProgress} from '@/features/group/History';
import {PastWeeks} from '@/features/group/PastWeeks';
import {useTicks} from '@/features/group/useTicks';
import {addDays, calendarDay} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Panel = {kind: 'add'; idea?: GoalIdea} | {kind: 'edit'; goal: GroupGoal} | null;

/**
 * The Goals view of the Group tab (T42): your goals this week as cards with boxes to tick, the week's progress on top,
 * your group's goals, and your past weeks.
 */
export function Goals({semester, home, refresh}: {
  semester: string;
  home: Required<Pick<GroupHome, 'goals' | 'weekOf' | 'today' | 'copyable'>>;
  refresh: () => Promise<void>;
}) {
  const {weekOf, today, copyable} = home;
  const toast = useToast();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<Panel>(null);
  const [copying, setCopying] = useState(false);
  const {tick, goals} = useTicks(home.goals, refresh, useCallback((message: string) => toast.error(message), [toast]));
  const past = useLiveQuery<GoalHistory>(groupPaths.weeks(semester), CALM);
  const history = past.data && Array.isArray(past.data.weeks) ? past.data : null;
  const mine = goals.filter((g) => g.mine);
  const theirs = goals.filter((g) => !g.mine);
  const {done, total} = weekProgress(mine);

  /** Runs a change and loads the week again. Returns '' on success, or the error message for a form to show. */
  async function run(action: () => Promise<unknown>, success: string): Promise<string> {
    try {
      await action();
      toast.success(success);
      void refresh();
      past.refresh();
      return '';
    } catch (e) {
      return (e as Error).message;
    }
  }

  async function copy() {
    setCopying(true);
    try {
      const {copied} = await copyLastWeek(semester);
      toast.success(copied === 1 ? '1 goal copied' : `${copied} goals copied`);
    } catch (e) {
      toast.error((e as Error).message);
    }
    await refresh();
    setCopying(false);
  }

  async function remove(goal: GroupGoal) {
    const yes = await confirm({
      title: 'Remove this goal?',
      body: `"${goal.title}" and its ticks leave this week, for you and your group.`,
      confirmLabel: 'Remove goal',
      tone: 'danger',
    });
    if (!yes) return;
    setPanel(null);
    const failed = await run(() => removeGoal(goal.id), 'Goal removed');
    if (failed) toast.error(failed);
  }

  async function hide(id: string) {
    const failed = await run(() => hideGoal(id), 'Hidden from your group');
    if (failed) toast.error(failed);
  }

  const copyButton = copyable > 0 && (
    <Button variant="secondary" disabled={copying} onClick={() => void copy()}>
      <Copy size={17} aria-hidden="true" />
      Copy last week's goals
    </Button>
  );

  return (
    <>
      <section aria-labelledby="my-goals" className="my-goals">
        <div className="section-heading list-heading">
          <h2 id="my-goals">My goals this week</h2>
          <span className="muted small">
            {calendarDay(weekOf)} – {calendarDay(addDays(weekOf, 6))}
          </span>
        </div>
        {mine.length === 0 ? (
          <EmptyState icon={Target} title="Set your goals for the week" action={copyButton}>
            Every week starts fresh on Monday. Tap an idea to start from it, or add your own.
            {!!history?.earlier.length && !history.weeks.length && ' Your earlier goals are under Past weeks.'}
            <span className="idea-row">
              {GOAL_IDEAS.map((idea) => (
                <button key={idea.label} type="button" className="chip" onClick={() => setPanel({kind: 'add', idea})}>
                  {idea.label}
                </button>
              ))}
            </span>
          </EmptyState>
        ) : (
          <>
            <div className="week-progress">
              <p>
                <strong>
                  {done} of {total}
                </strong>{' '}
                done
              </p>
              <progress value={done} max={total} aria-label="My week" />
            </div>
            <ul className="goal-list">
              {mine.map((g) => (
                <li key={g.id}>
                  <GoalCard goal={g} today={today} own={{onTick: (box, on) => tick(g.id, box, on), onOpen: () => setPanel({kind: 'edit', goal: g})}} />
                </li>
              ))}
            </ul>
            {copyButton && <div className="goal-actions">{copyButton}</div>}
          </>
        )}
        {/* New goal: a round "+" in the bottom corner, above the tab bar, resting after the last card. */}
        <div className="new-goal">
          <Button className="new-goal-button" aria-label="Add a goal" title="Add a goal" onClick={() => setPanel({kind: 'add'})}>
            <Plus size={26} aria-hidden="true" />
          </Button>
        </div>
      </section>

      <GroupProgress semester={semester} />

      <section aria-labelledby="group-goals">
        <h2 id="group-goals" className="list-heading">
          Group goals
        </h2>
        {theirs.length === 0 ? (
          <p className="muted">No one else in your group has set a goal this week yet.</p>
        ) : (
          <ul className="goal-list">
            {theirs.map((g) => (
              <li key={g.id}>
                <GoalCard goal={g} today={today} owner={g.display_name} onEncourage={(body) => run(() => commentOnGoal(g.id, body), 'Comment posted')} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="past-weeks">
        {past.error && <ErrorMessage message={past.error} />}
        {history && <PastWeeks history={history} onHide={(id) => void hide(id)} />}
      </div>

      {panel && (
        <GoalSheet
          goal={panel.kind === 'edit' ? panel.goal : undefined}
          idea={panel.kind === 'add' ? panel.idea : undefined}
          weekOf={weekOf}
          today={today}
          onClose={() => setPanel(null)}
          onSubmit={async (kind, fields) => {
            const failed = panel.kind === 'edit'
              ? await run(() => editGoal(panel.goal.id, fields), 'Goal saved')
              : await run(() => createGoal(semester, {...fields, kind}), 'Goal added');
            if (!failed) setPanel(null);
            return failed;
          }}
          onRemove={panel.kind === 'edit' ? () => void remove(panel.goal) : undefined}
        />
      )}
    </>
  );
}
