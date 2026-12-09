import {useState} from 'react';
import {Check, MessageCircle} from 'lucide-react';
import {Badge, Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GroupGoal} from '@/features/group/api';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {dueChip, goalFraction, goalProgressText, weekBreakdown} from '@/features/group/goalModel';
import {accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';
import {todayCentral} from '@/lib/format';

/** This week of a habit: one box per time for a small Times habit, otherwise a slim bar. Small under a tracker grid. */
export function WeekMeter({logged, target, unit, label, small = false}: {logged: number; target: number; unit: string | null | undefined; label: string; small?: boolean}) {
  const week = weekBreakdown(logged, target, unit);
  if (week.kind === 'bar') {
    return <progress className={'goal-bar' + (small ? ' small' : '')} value={week.fraction} max={1} aria-label={label} />;
  }
  // The progress line beside it says the same in words, so the boxes are only a picture of it.
  return (
    <ol className={'goal-boxes' + (small ? ' small' : '')} aria-hidden="true">
      {Array.from({length: week.total}, (_, i) => (
        <li key={i} className={i < week.filled ? 'filled' : undefined}>
          {i < week.filled && <Check size={small ? 12 : 18} strokeWidth={3} />}
        </li>
      ))}
    </ol>
  );
}

/**
 * A teammate's goal, in its color and with its emoji, where you can leave encouragement. Your own goals are tracker
 * cards (Tracker.tsx).
 */
export function GoalCard({goal: g, busy, onEncourage}: {goal: GroupGoal; busy: boolean; onEncourage: (body: string) => Promise<string>}) {
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const done = !!g.completed_at;
  const habit = g.kind === 'HABIT' && g.target !== null;
  const fraction = goalFraction(g);
  const weekMet = habit && g.week_progress >= g.target!;
  const due = dueChip(g.due_on, todayCentral(), done);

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
            {g.display_name}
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
      {due && <p className="goal-chips">{due.tone === 'quiet' ? <span className="muted small">{due.label}</span> : <Badge tone={due.tone}>{due.label}</Badge>}</p>}

      <p className="goal-progress">{goalProgressText(g)}</p>
      {habit && !done ? (
        <WeekMeter logged={g.week_progress} target={g.target!} unit={g.unit} label={'This week on ' + g.title} />
      ) : (
        fraction !== null && (
          <progress className="goal-bar" value={fraction} max={1} aria-label={'Progress on ' + g.title}>
            {Math.round(fraction * 100)}%
          </progress>
        )
      )}
      {g.photo_count > 0 && <GoalPhotos goal={g.id} owner={false} />}

      {writing ? (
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
      )}
    </article>
  );
}
