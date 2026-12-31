import {EyeOff, History} from 'lucide-react';
import {Badge, Fold} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {GoalHistory} from '@/features/group/api';
import {earlierResult} from '@/features/group/goalModel';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {calendarDay} from '@/lib/format';

/**
 * Your past weeks, one line each ("Week of Nov 30: 8 of 10 done"), and the goals you set before goals were weekly.
 * Only you see them. Nothing is ticked here any more; an earlier goal can still be hidden from the group, and its
 * photos deleted.
 */
export function PastWeeks({history, onHide}: {history: GoalHistory; onHide: (id: string) => void}) {
  const {weeks, earlier} = history;
  if (weeks.length === 0 && earlier.length === 0) return null;
  const line = (w: GoalHistory['weeks'][number]) => `Week of ${calendarDay(w.week_of)}: ${w.done} of ${w.total} done`;
  return (
    <Fold title="Past weeks" icon={History} summary={weeks.length ? line(weeks[0]) : 'Your earlier goals'}>
      {weeks.length > 0 && (
        <ul className="entry-log" aria-label="Past weeks">
          {weeks.map((w) => (
            <li key={w.week_of}>{line(w)}</li>
          ))}
        </ul>
      )}
      {earlier.length > 0 && (
        <>
          <h3 className="list-heading">Earlier goals</h3>
          <p className="muted small">From before goals were weekly, as you left them.</p>
          <ul className="entry-log" aria-label="Earlier goals">
            {earlier.map((g) => (
              <li key={g.id}>
                <div className="row-with-action">
                  <div>
                    <strong>{(g.emoji ? g.emoji + ' ' : '') + g.title}</strong>
                    <div className="muted small">{earlierResult(g)}</div>
                  </div>
                  {g.archived ? (
                    <Badge>Archived</Badge>
                  ) : g.visibility === 'ONLY_ME' ? (
                    <Badge>Only me</Badge>
                  ) : (
                    <Button variant="secondary" aria-label={`Hide ${g.title} from my group`} onClick={() => onHide(g.id)}>
                      <EyeOff size={16} aria-hidden="true" />
                      Hide from group
                    </Button>
                  )}
                </div>
                {g.photo_count > 0 && <GoalPhotos goal={g.id} owner canAdd={false} onlyMe={g.archived || g.visibility === 'ONLY_ME'} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </Fold>
  );
}
