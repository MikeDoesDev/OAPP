import {useState} from 'react';
import {Archive, Check, Lock, MessageCircle, MoreHorizontal, Pencil, RotateCcw} from 'lucide-react';
import {Badge, Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GroupGoal} from '@/features/group/api';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {dueChip, goalFraction, goalProgressText, quickLog, weekBreakdown} from '@/features/group/goalModel';
import {accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';
import {todayCentral} from '@/lib/format';

type OwnActions = {
  /** Logs a stored amount (the unit's one-tap amount, or 1 to mark a "do it once" goal done). */
  onLog: (amount: number, label: string) => void;
  onLogMore: () => void;
  onEdit: () => void;
  onComplete: (on: boolean) => void;
  onArchive: () => void;
};

/** This week of a habit: one box per time for a small Times habit, otherwise a slim bar. */
function WeekMeter({goal: g}: {goal: GroupGoal}) {
  const week = weekBreakdown(g.week_progress, g.target ?? 0, g.unit);
  if (week.kind === 'bar') {
    return <progress className="goal-bar" value={week.fraction} max={1} aria-label={'This week on ' + g.title} />;
  }
  // The progress line above says the same in words, so the boxes are only a picture of it.
  return (
    <ol className="goal-boxes" aria-hidden="true">
      {Array.from({length: week.total}, (_, i) => (
        <li key={i} className={i < week.filled ? 'filled' : undefined}>
          {i < week.filled && <Check size={18} strokeWidth={3} />}
        </li>
      ))}
    </ol>
  );
}

/**
 * One goal, in its color and with its emoji. On your own goal the big button logs the unit's usual amount in one tap,
 * "Log more" opens the stepper, and "More" holds the rest. On a teammate's goal you can leave encouragement.
 */
export function GoalCard({goal: g, busy, onEncourage, ...own}: {goal: GroupGoal; busy: boolean; onEncourage?: (body: string) => Promise<string>} & Partial<OwnActions>) {
  const [menu, setMenu] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const done = !!g.completed_at;
  const habit = g.kind === 'HABIT' && g.target !== null;
  const fraction = goalFraction(g);
  const weekMet = habit && g.week_progress >= g.target!;
  const due = dueChip(g.due_on, todayCentral(), done);
  const onlyMe = g.visibility === 'ONLY_ME';
  const quick = quickLog(g.unit);

  return (
    <article className={'panel goal accented' + (done ? ' goal-done' : '')} style={accentStyle(g.color)} aria-label={g.title}>
      <div className="goal-head">
        {g.emoji && (
          <span className="goal-emoji" aria-hidden="true">
            {g.emoji}
          </span>
        )}
        <div className="goal-title">
          <h3>{g.title}</h3>
          <p className="muted small">
            {g.mine ? 'Your goal' : g.display_name}
            {g.kind === 'HABIT' ? ' · weekly habit' : ''}
          </p>
        </div>
        {done ? (
          <Badge tone="success" icon={Check}>
            Completed
          </Badge>
        ) : weekMet ? (
          <Badge tone="success" icon={Check}>
            Week met
          </Badge>
        ) : null}
      </div>
      {(onlyMe || due) && (
        <p className="goal-chips">
          {onlyMe && (
            <Badge icon={Lock}>Only me</Badge>
          )}
          {due && (due.tone === 'quiet' ? <span className="muted small">{due.label}</span> : <Badge tone={due.tone}>{due.label}</Badge>)}
        </p>
      )}

      <p className="goal-progress">{goalProgressText(g)}</p>
      {habit && !done ? (
        <WeekMeter goal={g} />
      ) : (
        fraction !== null && (
          <progress className="goal-bar" value={fraction} max={1} aria-label={'Progress on ' + g.title}>
            {Math.round(fraction * 100)}%
          </progress>
        )
      )}

      {g.mine && own.onLog && (
        <div className="goal-actions">
          {!done &&
            (g.kind === 'DONE' ? (
              <Button className="log-button" disabled={busy} onClick={() => own.onLog?.(1, 'Marked done')}>
                <Check size={18} aria-hidden="true" />
                Mark done
              </Button>
            ) : (
              <Button className="log-button" aria-label={'Log ' + quick.label} onClick={() => own.onLog?.(quick.amount, 'Logged ' + quick.label)}>
                {quick.label}
              </Button>
            ))}
          {!done && g.kind !== 'DONE' && (
            <Button variant="secondary" disabled={busy} onClick={own.onLogMore}>
              Log more
            </Button>
          )}
          <Button variant="quiet" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={18} aria-hidden="true" />
            More
          </Button>
        </div>
      )}
      {g.mine && menu && (
        <div className="goal-menu">
          <Button variant="quiet" onClick={own.onEdit}>
            <Pencil size={16} aria-hidden="true" />
            Edit
          </Button>
          <Button variant="quiet" disabled={busy} onClick={() => own.onComplete?.(!done)}>
            {done ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
            {done ? 'Reopen' : 'Mark complete'}
          </Button>
          <Button variant="quiet" disabled={busy} onClick={own.onArchive}>
            <Archive size={16} aria-hidden="true" />
            Archive
          </Button>
        </div>
      )}
      {g.mine && menu && <GoalPhotos goal={g.id} owner onlyMe={onlyMe} />}
      {!g.mine && g.photo_count > 0 && <GoalPhotos goal={g.id} owner={false} />}

      {onEncourage &&
        (writing ? (
          <form
            className="comment-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const failed = await onEncourage(String(new FormData(form).get('body')));
              setError(failed);
              if (!failed) {
                form.reset();
                setWriting(false);
              }
            }}
          >
            <Field label={`Encourage ${g.display_name.split(' ')[0]}`} error={error}>
              <input name="body" required maxLength={1000} autoFocus />
            </Field>
            <Button disabled={busy}>Post</Button>
          </form>
        ) : (
          <div className="goal-actions">
            <Button variant="secondary" onClick={() => setWriting(true)}>
              <MessageCircle size={17} aria-hidden="true" />
              Encourage
            </Button>
          </div>
        ))}
    </article>
  );
}
