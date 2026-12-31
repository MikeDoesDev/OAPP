import {useId, useState, type FormEvent} from 'react';
import {CalendarCheck, Check, Minus, Plus, Repeat, Trash2, type LucideIcon} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GoalFields, GoalKind, GroupGoal} from '@/features/group/api';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {dueDayOf, dueDays, isEmojiIcon, MAX_BOXES} from '@/features/group/goalModel';
import {ACCENTS, accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';

const KINDS: Array<{kind: GoalKind; label: string; example: string; Icon: LucideIcon}> = [
  {kind: 'HABIT', label: 'A number of times', example: 'Work out 4 times', Icon: Repeat},
  {kind: 'DONE', label: 'Done by a day', example: 'Finish studying by Tuesday', Icon: CalendarCheck},
];

/** Starting points a member can tap instead of typing. */
export type GoalIdea = {label: string; title: string; kind: GoalKind; target: number};
export const GOAL_IDEAS: GoalIdea[] = [
  {label: 'Work out 4 times', title: 'Work out', kind: 'HABIT', target: 4},
  {label: 'Pray every day', title: 'Pray', kind: 'HABIT', target: 7},
  {label: 'Call home twice', title: 'Call home', kind: 'HABIT', target: 2},
  {label: 'Finish an assignment', title: 'Finish my assignment', kind: 'DONE', target: 1},
];

const SUNDAY = 7;

/** How many times this week, 1 to 14: tap − and +, or type. */
function TimesField({value, onChange}: {value: string; onChange: (value: string) => void}) {
  const id = useId();
  const step = (by: number) => onChange(String(Math.min(MAX_BOXES, Math.max(1, (Number(value) || 0) + by))));
  return (
    <div className="field">
      <label htmlFor={id}>Times this week</label>
      <div className="stepper">
        <Button type="button" variant="secondary" className="icon-button" aria-label="One less" disabled={Number(value) <= 1} onClick={() => step(-1)}>
          <Minus size={18} aria-hidden="true" />
        </Button>
        <input id={id} name="target" type="number" inputMode="numeric" required min={1} max={MAX_BOXES} step={1} value={value} onChange={(e) => onChange(e.target.value)} />
        <Button type="button" variant="secondary" className="icon-button" aria-label="One more" disabled={Number(value) >= MAX_BOXES} onClick={() => step(1)}>
          <Plus size={18} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/**
 * Add a goal for this week, or change one. A title and how many times (or the day) are enough; the emoji and color
 * wait under "Emoji and color". A goal's kind is fixed once it's added.
 */
export function GoalSheet({goal, idea, weekOf, today, onClose, onSubmit, onRemove}: {
  /** The goal to change; none to add one. */
  goal?: GroupGoal;
  /** An idea to start a new goal from, if the member tapped one. */
  idea?: GoalIdea;
  weekOf: string;
  today: string;
  onClose: () => void;
  /** Saves; resolves to '' or what went wrong. */
  onSubmit: (kind: GoalKind, fields: GoalFields) => Promise<string>;
  onRemove?: () => void;
}) {
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? idea?.kind ?? 'HABIT');
  const [times, setTimes] = useState(String((goal ?? idea)?.kind === 'HABIT' ? (goal ?? idea)!.target : 3));
  const [color, setColor] = useState<string | null>(goal?.color ?? null);
  const [shared, setShared] = useState(goal?.visibility !== 'ONLY_ME');
  const [looksOpen, setLooksOpen] = useState(false);
  const [error, setError] = useState('');
  const [emojiError, setEmojiError] = useState('');
  const [busy, setBusy] = useState(false);
  const shareHelp = useId();
  const dueDay = goal?.due_on ? dueDayOf(weekOf, goal.due_on) : SUNDAY;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const emoji = String(form.get('emoji') ?? '').trim();
    const badEmoji = emoji !== '' && !isEmojiIcon(emoji);
    setEmojiError(badEmoji ? 'Use an emoji, or leave this empty.' : '');
    if (badEmoji) {
      setLooksOpen(true);
      return;
    }
    setBusy(true);
    const failed = await onSubmit(kind, {
      title: String(form.get('title')).trim(),
      target: kind === 'HABIT' ? Number(times) : null,
      dueDay: kind === 'DONE' ? Number(form.get('due')) : null,
      visibility: shared ? 'GROUP' : 'ONLY_ME',
      color,
      emoji: emoji || null,
    });
    setBusy(false);
    setError(failed);
  }

  return (
    <Sheet open onClose={onClose} title={goal ? 'Edit goal' : 'Add a goal'} description={goal ? undefined : 'For this week, Monday to Sunday. Goals never affect your points.'}>
      <form className="form-stack" onSubmit={submit}>
        <Field label="What's the goal?">
          <input name="title" required maxLength={160} defaultValue={goal?.title ?? idea?.title} autoFocus={!goal} />
        </Field>
        {!goal && (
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
        )}
        {kind === 'HABIT' ? (
          <TimesField value={times} onChange={setTimes} />
        ) : (
          <Field label="Done by">
            <select name="due" defaultValue={dueDay}>
              {dueDays(weekOf, today).map((d) => (
                <option key={d.value} value={d.value} disabled={d.past && d.value !== dueDay}>
                  {d.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="share-switch">
          <label className="switch">
            <input type="checkbox" role="switch" checked={shared} aria-describedby={shareHelp} onChange={(e) => setShared(e.target.checked)} />
            Show to my group
          </label>
          <p id={shareHelp} className="muted small">
            {shared ? 'Your group sees this goal, its boxes and photos, and can cheer you on.' : 'Only you see this goal, its boxes and photos.'}
          </p>
        </div>
        <details className="goal-looks" open={looksOpen} onToggle={(e) => setLooksOpen(e.currentTarget.open)}>
          <summary>Emoji and color</summary>
          <div className="form-stack">
            <Field label="Emoji" optional hint="Shown on the card. Use your phone's emoji keyboard." error={emojiError} className="emoji-field">
              <input name="emoji" maxLength={16} autoComplete="off" defaultValue={goal?.emoji ?? ''} />
            </Field>
            <fieldset className="goal-colors">
              <legend>Color</legend>
              {ACCENTS.map((accent) => {
                const checked = (color ?? ACCENTS[0].key) === accent.key;
                return (
                  <label key={accent.key} className="goal-color accented" style={accentStyle(accent.key)}>
                    <input type="radio" name="color" value={accent.key} checked={checked} onChange={() => setColor(accent.key)} />
                    <span className="accent-swatch" aria-hidden="true">
                      {checked && <Check size={16} />}
                    </span>
                    <span className="sr-only">{accent.label}</span>
                  </label>
                );
              })}
            </fieldset>
          </div>
        </details>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{goal ? 'Save goal' : 'Add goal'}</Button>
        </footer>
      </form>
      {goal && (
        <div className="goal-more">
          <GoalPhotos goal={goal.id} owner onlyMe={goal.visibility === 'ONLY_ME'} />
          <Button variant="quiet" onClick={onRemove}>
            <Trash2 size={17} aria-hidden="true" />
            Remove from this week
          </Button>
        </div>
      )}
    </Sheet>
  );
}
