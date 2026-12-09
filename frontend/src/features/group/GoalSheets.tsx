import {dateOnly} from '@/lib/format';
import {useState, type FormEvent} from 'react';
import {CheckCircle2, Hash, Repeat, type LucideIcon} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GoalKind, GroupGoal, NewGoal} from '@/features/group/api';

const KINDS: Array<{kind: GoalKind; label: string; example: string; Icon: LucideIcon}> = [
  {kind: 'DONE', label: 'Do it once', example: 'Run a 5K', Icon: CheckCircle2},
  {kind: 'COUNT', label: 'Reach a number', example: 'Read 3 books', Icon: Hash},
  {kind: 'HABIT', label: 'Weekly habit', example: 'Work out 4 times a week', Icon: Repeat},
];

/** Starting points a member can tap instead of typing. */
export const GOAL_IDEAS: Array<NewGoal & {label: string}> = [
  {label: 'Read 3 books', title: 'Read 3 books', kind: 'COUNT', target: 3, dueOn: null},
  {label: 'Work out 4× a week', title: 'Work out', kind: 'HABIT', target: 4, dueOn: null},
  {label: 'Run a 5K', title: 'Run a 5K', kind: 'DONE', target: null, dueOn: null},
  {label: 'No phone first 30 minutes', title: 'No phone for the first 30 minutes of the day', kind: 'HABIT', target: 5, dueOn: null},
];

/**
 * Add a goal. A title is enough: the kind defaults to "Do it once", and target and deadline are optional
 * (a weekly habit needs its number).
 */
export function AddGoalSheet({start, busy, onClose, onSubmit}: {
  /** A starter idea to pre-fill, if the member tapped one. */
  start?: NewGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (goal: NewGoal) => Promise<string>;
}) {
  const [kind, setKind] = useState<GoalKind>(start?.kind ?? 'DONE');
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const target = f.get('target') ? Number(f.get('target')) : null;
    setError(await onSubmit({title: String(f.get('title')).trim(), kind, target: kind === 'DONE' ? null : target, dueOn: String(f.get('due') ?? '') || null}));
  }

  return (
    <Sheet open onClose={onClose} title="Add a goal" description="Only your group can see your goals. They never affect your points.">
      <form className="form-stack" onSubmit={submit}>
        <Field label="What's the goal?">
          <input name="title" required maxLength={160} defaultValue={start?.title} placeholder={KINDS.find((k) => k.kind === kind)!.example} autoFocus />
        </Field>
        <fieldset className="kind-picker">
          <legend>What kind of goal?</legend>
          {KINDS.map(({kind: value, label, example, Icon}) => (
            <label key={value} className={kind === value ? 'kind-option selected' : 'kind-option'}>
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
              <Icon size={20} aria-hidden="true" />
              <span>
                <strong>{label}</strong>
                <span className="muted small">e.g. {example}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {kind === 'COUNT' && (
          <Field label="How many?" optional hint="Leave blank to just keep a running count.">
            <input name="target" type="number" min={1} max={1000000} step={1} defaultValue={start?.kind === 'COUNT' ? (start.target ?? '') : ''} />
          </Field>
        )}
        {kind === 'HABIT' && (
          <Field label="Times a week" hint="The count starts over every Monday.">
            <input name="target" type="number" min={1} max={50} step={1} required defaultValue={start?.kind === 'HABIT' ? (start.target ?? 3) : 3} />
          </Field>
        )}
        <Field label="Deadline" optional>
          <input name="due" type="date" />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Adding…' : 'Add goal'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Change a goal's title, target or deadline. Its kind and progress stay as they are. */
export function EditGoalSheet({goal, busy, onClose, onSubmit}: {
  goal: GroupGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (edit: {title: string; target: number | null; dueOn: string | null}) => Promise<string>;
}) {
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(await onSubmit({title: String(f.get('title')).trim(), target: f.get('target') ? Number(f.get('target')) : null, dueOn: String(f.get('due') ?? '') || null}));
  }
  return (
    <Sheet open onClose={onClose} title="Edit goal">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Goal">
          <input name="title" required maxLength={160} defaultValue={goal.title} />
        </Field>
        {goal.kind === 'COUNT' && (
          <Field label="How many?" optional hint="Leave blank to just keep a running count.">
            <input name="target" type="number" min={1} max={1000000} step={1} defaultValue={goal.target ?? ''} />
          </Field>
        )}
        {goal.kind === 'HABIT' && (
          <Field label="Times a week">
            <input name="target" type="number" min={1} max={50} step={1} required defaultValue={goal.target ?? 3} />
          </Field>
        )}
        <Field label="Deadline" optional>
          <input name="due" type="date" defaultValue={dateOnly(goal.due_on)} />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Save goal</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Log more than one, add a note, or fix a mistake with a negative number. The +1 button covers the common case. */
export function LogSheet({goal, busy, onClose, onSubmit}: {
  goal: GroupGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amount: number, note: string | null) => Promise<string>;
}) {
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(await onSubmit(Number(f.get('amount')), String(f.get('note') ?? '').trim() || null));
  }
  return (
    <Sheet open onClose={onClose} title="Log progress" description={goal.title}>
      <form className="form-stack" onSubmit={submit}>
        <Field label="How much?" hint="Use a negative number to fix a mistake.">
          <input name="amount" type="number" min={-1000} max={1000} step={1} defaultValue={1} required />
        </Field>
        <Field label="Note" optional hint="Your group sees this in Activity.">
          <input name="note" maxLength={1000} placeholder="e.g. Finished chapter 4" />
        </Field>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Log progress</Button>
        </footer>
      </form>
    </Sheet>
  );
}
