import {useId, useState, type FormEvent} from 'react';
import {Check, CheckCircle2, Hash, Minus, Plus, Repeat, type LucideIcon} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {Field, Segmented} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GoalFields, GoalKind, GoalUnit, GoalVisibility, GroupGoal, NewGoal} from '@/features/group/api';
import {isEmojiIcon} from '@/features/group/goalModel';
import {ACCENTS, accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';
import {dateOnly} from '@/lib/format';
import {formatNumber, fromStored, GOAL_UNITS, toStored, unitOf} from '@/lib/units';

const KINDS: Array<{kind: GoalKind; label: string; example: string; Icon: LucideIcon}> = [
  {kind: 'DONE', label: 'Do it once', example: 'Run a 5K', Icon: CheckCircle2},
  {kind: 'COUNT', label: 'Reach a number', example: 'Read 300 pages', Icon: Hash},
  {kind: 'HABIT', label: 'Weekly habit', example: 'Pray 150 minutes a week', Icon: Repeat},
];

const idea = (label: string, title: string, kind: GoalKind, unit: GoalUnit, target: number | null): NewGoal & {label: string} => ({
  label, title, kind, unit, target, dueOn: null, visibility: 'GROUP', color: null, emoji: null,
});

/** Starting points a member can tap instead of typing. Targets are stored amounts. */
export const GOAL_IDEAS: Array<NewGoal & {label: string}> = [
  idea('Work out 4× a week', 'Work out', 'HABIT', 'TIMES', 4),
  idea('150 min of prayer a week', 'Pray', 'HABIT', 'MINUTES', 150),
  idea('Run 10 miles a week', 'Run', 'HABIT', 'MILES', 100),
  idea('Read 300 pages', 'Read 300 pages', 'COUNT', 'PAGES', 300),
  idea('Run a 5K', 'Run a 5K', 'DONE', 'TIMES', null),
];

type Looks = {color: string | null; emoji: string | null; visibility: GoalVisibility};

/** The target in whole units for an input, or '' when there is none. */
const shownTarget = (target: number | null | undefined, unit: GoalUnit) => (target == null ? '' : fromStored(target, unit));

/**
 * The parts of the add and edit sheets that are the same: the target in the goal's unit, the deadline, the emoji and
 * color, and who sees it. Uncontrolled inputs are read from the form on submit (readFields).
 */
function SharedFields({kind, unit, target, dueOn, looks, setLooks, emojiError}: {
  kind: GoalKind;
  unit: GoalUnit;
  target: number | null | undefined;
  dueOn: string | null | undefined;
  looks: Looks;
  setLooks: (looks: Looks) => void;
  emojiError: string;
}) {
  const info = unitOf(unit);
  const shared = looks.visibility === 'GROUP';
  const switchHelp = useId();
  const decimals = info.scale > 1 ? 1 / info.scale : 1;
  const word = info.word[0].toUpperCase() + info.word.slice(1);
  return (
    <>
      {kind === 'COUNT' && (
        <Field label={`How many ${info.word}?`} optional hint="Leave blank to just keep a running count.">
          <input key={unit} name="target" type="number" inputMode="decimal" min={decimals} max={1000000 / info.scale} step={decimals} defaultValue={shownTarget(target, unit)} />
        </Field>
      )}
      {kind === 'HABIT' && (
        <Field label={`${word} a week`} hint="The count starts over every Monday.">
          <input key={unit} name="target" type="number" inputMode="decimal" min={decimals} max={info.weeklyMax} step={decimals} required defaultValue={shownTarget(target, unit) || (unit === 'TIMES' ? 3 : '')} />
        </Field>
      )}
      <Field label="Deadline" optional>
        <input name="due" type="date" defaultValue={dateOnly(dueOn)} />
      </Field>
      <Field label="Emoji" optional hint="Shown on the card. Use your phone's emoji keyboard." error={emojiError} className="emoji-field">
        <input name="emoji" maxLength={16} autoComplete="off" defaultValue={looks.emoji ?? ''} />
      </Field>
      <fieldset className="goal-colors">
        <legend>Color</legend>
        {ACCENTS.map((accent) => {
          const checked = (looks.color ?? ACCENTS[0].key) === accent.key;
          return (
            <label key={accent.key} className="goal-color accented" style={accentStyle(accent.key)}>
              <input type="radio" name="color" value={accent.key} checked={checked} onChange={() => setLooks({...looks, color: accent.key})} />
              <span className="accent-swatch" aria-hidden="true">
                {checked && <Check size={16} />}
              </span>
              <span className="sr-only">{accent.label}</span>
            </label>
          );
        })}
      </fieldset>
      <div className="share-switch">
        <label className="switch">
          <input type="checkbox" role="switch" checked={shared} aria-describedby={switchHelp}
            onChange={(e) => setLooks({...looks, visibility: e.target.checked ? 'GROUP' : 'ONLY_ME'})} />
          Show to my group
        </label>
        <p id={switchHelp} className="muted small">
          {shared ? 'Your group sees this goal, its progress and photos, and can cheer you on.' : 'Only you see this goal, its progress and photos.'}
        </p>
      </div>
    </>
  );
}

/** The fields both sheets send, from the form and the controlled choices; an error message for the emoji instead. */
function readFields(form: HTMLFormElement, kind: GoalKind, unit: GoalUnit, looks: Looks): GoalFields | string {
  const f = new FormData(form);
  const emoji = String(f.get('emoji') ?? '').trim();
  if (emoji && !isEmojiIcon(emoji)) return 'Use an emoji, or leave this empty.';
  const target = f.get('target') ? toStored(Number(f.get('target')), unit) : null;
  return {
    title: String(f.get('title')).trim(),
    target: kind === 'DONE' ? null : target,
    dueOn: String(f.get('due') ?? '') || null,
    unit: kind === 'DONE' ? 'TIMES' : unit,
    visibility: looks.visibility,
    color: looks.color,
    emoji: emoji || null,
  };
}

const UNIT_OPTIONS = GOAL_UNITS.map((u) => ({value: u.unit, label: u.label}));

/**
 * Add a goal. A title is enough: the kind defaults to "Do it once", and target and deadline are optional
 * (a weekly habit needs its amount). Habits and numbers count times by default.
 */
export function AddGoalSheet({start, busy, onClose, onSubmit}: {
  /** A starter idea to pre-fill, if the member tapped one. */
  start?: NewGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (goal: NewGoal) => Promise<string>;
}) {
  const [kind, setKind] = useState<GoalKind>(start?.kind ?? 'DONE');
  const [unit, setUnit] = useState<GoalUnit>(start?.unit ?? 'TIMES');
  const [looks, setLooks] = useState<Looks>({color: null, emoji: null, visibility: 'GROUP'});
  const [error, setError] = useState('');
  const [emojiError, setEmojiError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = readFields(e.currentTarget, kind, unit, looks);
    setEmojiError(typeof fields === 'string' ? fields : '');
    if (typeof fields !== 'string') setError(await onSubmit({...fields, kind}));
  }

  return (
    <Sheet open onClose={onClose} title="Add a goal" description="Goals never affect your points.">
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
        {kind !== 'DONE' && (
          <div className="field">
            <span className="field-label" aria-hidden="true">Count in</span>
            <Segmented label="Count in" value={unit} options={UNIT_OPTIONS} onChange={setUnit} />
          </div>
        )}
        <SharedFields kind={kind} unit={unit} target={start?.kind === kind && start.unit === unit ? start.target : null} dueOn={null}
          looks={looks} setLooks={setLooks} emojiError={emojiError} />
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

/** Change a goal's title, target, deadline, looks or who sees it. Its kind stays; its unit stays once it has a log. */
export function EditGoalSheet({goal, busy, onClose, onSubmit}: {
  goal: GroupGoal;
  busy: boolean;
  onClose: () => void;
  onSubmit: (edit: GoalFields) => Promise<string>;
}) {
  const [unit, setUnit] = useState<GoalUnit>(goal.unit ?? 'TIMES');
  const [looks, setLooks] = useState<Looks>({color: goal.color ?? null, emoji: goal.emoji ?? null, visibility: goal.visibility ?? 'GROUP'});
  const [error, setError] = useState('');
  const [emojiError, setEmojiError] = useState('');
  const unitFixed = goal.has_logs !== false;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = readFields(e.currentTarget, goal.kind, unit, looks);
    setEmojiError(typeof fields === 'string' ? fields : '');
    if (typeof fields !== 'string') setError(await onSubmit(fields));
  }

  return (
    <Sheet open onClose={onClose} title="Edit goal">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Goal">
          <input name="title" required maxLength={160} defaultValue={goal.title} />
        </Field>
        {goal.kind !== 'DONE' &&
          (unitFixed ? (
            <p className="muted small">Counts {unitOf(unit).word}. The unit stays once progress is logged, so your history keeps its meaning.</p>
          ) : (
            <div className="field">
              <span className="field-label" aria-hidden="true">Count in</span>
              <Segmented label="Count in" value={unit} options={UNIT_OPTIONS} onChange={setUnit} />
            </div>
          ))}
        <SharedFields kind={goal.kind} unit={unit} target={unit === goal.unit || !goal.unit ? goal.target : null} dueOn={goal.due_on}
          looks={looks} setLooks={setLooks} emojiError={emojiError} />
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

/**
 * Log more than the one-tap amount, add a note, or fix a mistake with a negative amount. The stepper moves by the
 * unit's step (1 time, 5 min, 0.5 mi, 1 page); the box takes any amount.
 */
export function LogSheet({goal, busy, onClose, onSubmit}: {
  goal: GroupGoal;
  busy: boolean;
  onClose: () => void;
  /** The stored amount (tenths of a mile) and the note. */
  onSubmit: (amount: number, note: string | null) => Promise<string>;
}) {
  const info = unitOf(goal.unit);
  const [value, setValue] = useState(String(info.quick));
  const [error, setError] = useState('');
  const id = useId();
  const max = 1000 / info.scale;
  const step = (by: number) => {
    const next = Math.round(((Number(value) || 0) + by) * 10) / 10;
    setValue(String(Math.min(max, Math.max(-max, next))));
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const amount = toStored(Number(value), info.unit);
    if (!amount) {
      setError('Enter how much to add.');
      return;
    }
    setError(await onSubmit(amount, String(new FormData(e.currentTarget).get('note') ?? '').trim() || null));
  }

  return (
    <Sheet open onClose={onClose} title="Log progress" description={goal.title}>
      <form className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor={id}>How many {info.word}?</label>
          <div className="stepper">
            <Button type="button" variant="secondary" className="icon-button" aria-label={`${formatNumber(info.step)} less`} onClick={() => step(-info.step)}>
              <Minus size={18} aria-hidden="true" />
            </Button>
            <input id={id} name="amount" type="number" inputMode="decimal" required min={-max} max={max} step={1 / info.scale}
              value={value} onChange={(e) => setValue(e.target.value)} aria-describedby={id + '-hint'} />
            <Button type="button" variant="secondary" className="icon-button" aria-label={`${formatNumber(info.step)} more`} onClick={() => step(info.step)}>
              <Plus size={18} aria-hidden="true" />
            </Button>
          </div>
          <p id={id + '-hint'} className="field-hint">Use a negative number to fix a mistake.</p>
        </div>
        <Field label="Note" optional hint={goal.visibility === 'ONLY_ME' ? 'Only you see it.' : 'Your group sees this in Activity.'}>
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
