import {useId, useState} from 'react';
import {Check, Lock, MessageCircle, Pencil} from 'lucide-react';
import {Badge, Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GroupGoal} from '@/features/group/api';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {dueChip} from '@/features/group/goalModel';
import {accentStyle} from '@/features/me/accents';
import '@/features/me/profile.css'; // .accented: the color preset for the current theme
import '@/features/group/goals.css';

/** The boxes of a goal. With `onTick` each one is a checkbox; without it they are a picture of the words beside them. */
function Boxes({goal: g, onTick}: {goal: GroupGoal; onTick?: (box: number, on: boolean) => void}) {
  const numbers = Array.from({length: g.target}, (_, i) => i + 1);
  return (
    <ul className="goal-boxes" aria-hidden={onTick ? undefined : true}>
      {numbers.map((box) => {
        const ticked = g.boxes.includes(box);
        const mark = <span className="goal-box-mark">{ticked && <Check size={22} strokeWidth={3} aria-hidden="true" />}</span>;
        return (
          <li key={box} className={'goal-box' + (ticked ? ' ticked' : '')}>
            {onTick && (
              <input type="checkbox" checked={ticked} onChange={(e) => onTick(box, e.target.checked)}
                aria-label={g.kind === 'DONE' ? `${g.title}: done` : `${g.title}: ${box} of ${g.target}`} />
            )}
            {mark}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One of this week's goals, in its color: the title, how far along it is, and its boxes. On your own goals (`own`) the
 * boxes can be ticked and the pencil opens the goal; a teammate's are read-only, with `onEncourage` to leave a comment.
 */
export function GoalCard({goal: g, today, owner, own, onEncourage}: {
  goal: GroupGoal;
  today: string;
  /** Whose goal it is, where the list mixes people. */
  owner?: string;
  own?: {onTick: (box: number, on: boolean) => void; onOpen: () => void};
  /** Posts a comment; resolves to '' or what went wrong. */
  onEncourage?: (body: string) => Promise<string>;
}) {
  const titleId = useId();
  const done = g.boxes.length >= g.target;
  const due = dueChip(g.due_on, today, done);
  const progress = g.kind === 'DONE' ? (done ? 'Done' : 'Not done yet') : `${g.boxes.length} of ${g.target} done`;
  return (
    <article className={'panel goal accented' + (done ? ' goal-done' : '')} style={accentStyle(g.color)} aria-labelledby={titleId}>
      <div className="goal-head">
        {g.emoji && (
          <span className="goal-emoji" aria-hidden="true">
            {g.emoji}
          </span>
        )}
        <div className="goal-title">
          <h3 id={titleId}>{g.title}</h3>
          <p className="goal-facts muted small">
            {owner && <span>{owner}</span>}
            <span>{progress}</span>
            {due && (due.tone === 'quiet' ? <span>{due.label}</span> : <Badge tone={due.tone}>{due.label}</Badge>)}
            {g.visibility === 'ONLY_ME' && <Badge icon={Lock}>Only me</Badge>}
          </p>
        </div>
        {own && (
          <Button variant="quiet" className="icon-button" aria-label={'Edit ' + g.title} onClick={own.onOpen}>
            <Pencil size={18} aria-hidden="true" />
          </Button>
        )}
      </div>
      <Boxes goal={g} onTick={own?.onTick} />
      {!own && g.photo_count > 0 && <GoalPhotos goal={g.id} owner={false} />}
      {onEncourage && <Encourage name={g.display_name.split(' ')[0]} onPost={onEncourage} />}
    </article>
  );
}

function Encourage({name, onPost}: {name: string; onPost: (body: string) => Promise<string>}) {
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!writing) {
    return (
      <div className="goal-actions">
        <Button variant="secondary" onClick={() => setWriting(true)}>
          <MessageCircle size={17} aria-hidden="true" />
          Encourage
        </Button>
      </div>
    );
  }
  return (
    <form
      className="comment-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = String(new FormData(e.currentTarget).get('body'));
        setBusy(true);
        const failed = await onPost(body);
        setBusy(false);
        setError(failed);
        if (!failed) setWriting(false);
      }}
    >
      <Field label={`Encourage ${name}`} error={error}>
        <input name="body" required maxLength={1000} autoFocus />
      </Field>
      <Button disabled={busy}>Post</Button>
    </form>
  );
}
