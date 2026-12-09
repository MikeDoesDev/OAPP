import {useState} from 'react';
import {Archive, Check, MessageCircle, MoreHorizontal, Pencil, Plus, RotateCcw} from 'lucide-react';
import {Badge, Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {goalFraction, goalProgressText, type GroupGoal} from '@/features/group/api';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {calendarDay} from '@/lib/format';

type OwnActions = {
  onLogOne: () => void;
  onLogMore: () => void;
  onEdit: () => void;
  onComplete: (on: boolean) => void;
  onArchive: () => void;
};

/**
 * One goal. On your own goal the big button logs progress in one tap, and "More" holds the rest.
 * On a teammate's goal you can leave encouragement.
 */
export function GoalCard({goal: g, busy, onEncourage, ...own}: {goal: GroupGoal; busy: boolean; onEncourage?: (body: string) => Promise<string>} & Partial<OwnActions>) {
  const [menu, setMenu] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const done = !!g.completed_at;
  const fraction = goalFraction(g);
  const weekMet = g.kind === 'HABIT' && g.target !== null && g.week_progress >= g.target;

  return (
    <article className={'panel goal' + (done ? ' goal-done' : '')} aria-label={g.title}>
      <div className="goal-head">
        <div>
          <h3>{g.title}</h3>
          <p className="muted small">
            {g.mine ? 'Your goal' : g.display_name}
            {g.kind === 'HABIT' ? ' · weekly habit' : ''}
            {g.due_on ? ` · due ${calendarDay(g.due_on)}` : ''}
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

      <p className="goal-progress">{goalProgressText(g)}</p>
      {fraction !== null && (
        <progress value={fraction} max={1} aria-label={'Progress on ' + g.title}>
          {Math.round(fraction * 100)}%
        </progress>
      )}

      {g.mine && own.onLogOne && (
        <div className="goal-actions">
          {!done && (
            <Button className="log-button" disabled={busy} onClick={own.onLogOne}>
              {g.kind === 'DONE' ? (
                <>
                  <Check size={18} aria-hidden="true" />
                  Mark done
                </>
              ) : (
                <>
                  <Plus size={18} aria-hidden="true" />
                  Log 1
                </>
              )}
            </Button>
          )}
          {!done && g.kind !== 'DONE' && (
            <Button variant="secondary" disabled={busy} onClick={own.onLogMore}>
              Log more or add a note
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
      {g.mine && menu && <GoalPhotos goal={g.id} owner />}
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
