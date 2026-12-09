import {useState} from 'react';
import {CalendarDays, Plus, Target} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {EmptyState} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {
  commentOnGoal,
  createGoal,
  editGoal,
  groupPaths,
  logProgress,
  setGoalArchived,
  setGoalCompleted,
  type ArchivedGoal,
  type GroupGoal,
  type GroupHome,
  type NewGoal,
} from '@/features/group/api';
import {GoalCard} from '@/features/group/GoalCard';
import {AddGoalSheet, EditGoalSheet, GOAL_IDEAS, LogSheet} from '@/features/group/GoalSheets';
import {GroupProgress} from '@/features/group/History';
import {Link} from '@/lib/router';
import {formatAmount, formatProgress, formatSoFar} from '@/lib/units';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Panel = {kind: 'add'; start?: NewGoal} | {kind: 'edit'; goal: GroupGoal} | {kind: 'log'; goal: GroupGoal} | null;

/** The Goals view of the Group tab: your goals, your group's goals, and your archived goals. */
export function Goals({semester, goals, refresh}: {semester: string; goals: GroupGoal[]; refresh: () => void}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  // The same shared query GroupPage shows, so a one-tap log can show on the card before the server answers.
  const {optimistic} = useLiveQuery<GroupHome>(groupPaths.home(semester), CALM);
  // Open goals first, so the first card's Log button is the screen's main action; finished ones follow.
  const mine = goals.filter((g) => g.mine).sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at));
  const hasOpenGoal = mine.some((g) => !g.completed_at);
  const theirs = goals.filter((g) => !g.mine);

  /** Runs a change and refreshes. Returns '' on success or the error message for a form to show. */
  async function run(action: () => Promise<unknown>, success: string): Promise<string> {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      refresh();
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  /** For buttons on a card, where there is no form to show an error in. */
  async function quick(action: () => Promise<unknown>, success: string) {
    const failed = await run(action, success);
    if (failed) toast.error(failed);
  }

  /** One tap: the boxes fill and the numbers move at once; they go back with a message if the save fails. */
  async function logNow(goal: GroupGoal, amount: number, success: string) {
    const add = (g: GroupGoal): GroupGoal => {
      if (g.id !== goal.id) return g;
      const progress = g.kind === 'DONE' ? 1 : g.progress + amount;
      const finished = g.kind === 'DONE' || (g.kind === 'COUNT' && g.target !== null && progress >= g.target);
      return {...g, progress, week_progress: g.week_progress + amount, has_logs: true, completed_at: finished ? (g.completed_at ?? new Date().toISOString()) : g.completed_at};
    };
    try {
      await optimistic((home) => ({...home, goals: home.goals?.map(add)}), () => logProgress(goal.id, amount, null));
      toast.success(success);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function archive(goal: GroupGoal) {
    const yes = await confirm({
      title: 'Archive this goal?',
      body: `"${goal.title}" and its activity are hidden from your group. Nothing is deleted, and you can restore it from Archived goals.`,
      confirmLabel: 'Archive',
    });
    if (yes) await quick(() => setGoalArchived(goal.id, true), 'Archived');
  }

  return (
    <>
      <section aria-labelledby="my-goals">
        <div className="section-heading list-heading">
          <h2 id="my-goals">My goals</h2>
          <span className="button-row">
            {/* Was a fourth tab; on phones it wrapped to a second row (mobile-ux-plan item 7). */}
            <Button asChild variant="quiet">
              <Link to="/group/month">
                <CalendarDays size={18} aria-hidden="true" />
                My month
              </Link>
            </Button>
            <Button variant={hasOpenGoal ? 'secondary' : 'primary'} onClick={() => setPanel({kind: 'add'})}>
              <Plus size={18} aria-hidden="true" />
              Add a goal
            </Button>
          </span>
        </div>
        {mine.length === 0 && (
          <EmptyState icon={Target} title="Set your first goal">
            A title is all it takes. Tap an idea to start from it, or add your own.
            <span className="idea-row">
              {GOAL_IDEAS.map((idea) => (
                <button key={idea.label} type="button" className="chip" onClick={() => setPanel({kind: 'add', start: idea})}>
                  {idea.label}
                </button>
              ))}
            </span>
          </EmptyState>
        )}
        <ul className="goal-list">
          {mine.map((g) => (
            <li key={g.id}>
              <GoalCard
                goal={g}
                busy={busy}
                onLog={(amount, success) => void logNow(g, amount, success)}
                onLogMore={() => setPanel({kind: 'log', goal: g})}
                onEdit={() => setPanel({kind: 'edit', goal: g})}
                onComplete={(on) => void quick(() => setGoalCompleted(g.id, on), on ? 'Goal completed' : 'Goal reopened')}
                onArchive={() => void archive(g)}
              />
            </li>
          ))}
        </ul>
      </section>

      <GroupProgress semester={semester} />

      <section aria-labelledby="group-goals">
        <h2 id="group-goals" className="list-heading">
          Group goals
        </h2>
        {theirs.length === 0 ? (
          <p className="muted">No one else in your group has set a goal yet.</p>
        ) : (
          <ul className="goal-list">
            {theirs.map((g) => (
              <li key={g.id}>
                <GoalCard goal={g} busy={busy} onEncourage={(body) => run(() => commentOnGoal(g.id, body), 'Comment posted')} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <ArchivedGoals semester={semester} onRestore={(id) => void quick(() => setGoalArchived(id, false), 'Restored')} busy={busy} />

      {panel?.kind === 'add' && (
        <AddGoalSheet
          start={panel.start}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (goal) => {
            const failed = await run(() => createGoal(semester, goal), 'Goal added');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
      {panel?.kind === 'edit' && (
        <EditGoalSheet
          goal={panel.goal}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (edit) => {
            const failed = await run(() => editGoal(panel.goal.id, edit), 'Goal saved');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
      {panel?.kind === 'log' && (
        <LogSheet
          goal={panel.goal}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (amount, note) => {
            const failed = await run(() => logProgress(panel.goal.id, amount, note), amount > 0 ? `Logged +${formatAmount(amount, panel.goal.unit)}` : 'Progress corrected');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
    </>
  );
}

/** Your own archived goals, shown only when you have some, so one can be brought back. */
function ArchivedGoals({semester, onRestore, busy}: {semester: string; onRestore: (id: string) => void; busy: boolean}) {
  const [open, setOpen] = useState(false);
  const live = useLiveQuery<ArchivedGoal[]>(open ? groupPaths.archived(semester) : null, CALM);
  const rows = Array.isArray(live.data) ? live.data : [];
  return (
    <details className="archived-goals" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Archived goals</summary>
      {live.error && <ErrorMessage message={live.error} />}
      {live.data && rows.length === 0 && <p className="muted">You have no archived goals.</p>}
      <ul className="entry-log">
        {rows.map((g) => (
          <li key={g.id} className="row-with-action">
            <div>
              <strong>{g.title}</strong>
              <div className="muted small">{g.target === null ? formatSoFar(g.progress, g.unit) : formatProgress(g.progress, g.target, g.unit)}</div>
            </div>
            <Button variant="secondary" disabled={busy} onClick={() => onRestore(g.id)}>
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
