import {useEffect, useState} from 'react';
import {Target} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {EmptyState, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {cheerUpdate, groupPaths, type FeedItem, type GroupMember, type TeammateWeek} from '@/features/group/api';
import {GoalCard} from '@/features/group/GoalCard';
import {weekProgress} from '@/features/group/goalModel';
import {activityText} from '@/features/group/feedModel';
import {CheerChip} from '@/features/group/Reactions';
import {hasNews, stripNames, teammates, useTeammatesSeen} from '@/features/group/teammates';
import {Avatar} from '@/features/me/Profile';
import {relativeTime, todayCentral} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/**
 * The teammate strip (T31): your teammates' faces and first names at the top of Group, alphabetical (D14), scrolling
 * sideways inside its own box. A dot marks news since you last opened that teammate's week; tap a face to open it.
 */
export function TeammateStrip({semester, members, memberId, onChange}: {
  semester: string;
  members: GroupMember[];
  memberId: string;
  /** Loads the Group page again, after a cheer from the sheet, so the feed agrees with it. */
  onChange: () => void;
}) {
  const {seen, markSeen} = useTeammatesSeen();
  const [open, setOpen] = useState<GroupMember | null>(null);
  const people = teammates(members, memberId);
  const names = stripNames(people);
  if (people.length === 0) return null;

  return (
    <>
      <ul className="teammate-strip" aria-label="Teammates">
        {people.map((m) => {
          const news = hasNews(m.last_activity, seen[m.id]);
          return (
            <li key={m.id}>
              <button
                type="button"
                className="teammate"
                aria-label={`${m.display_name}'s week${news ? ', new activity' : ''}`}
                onClick={() => {
                  markSeen(m.id, m.last_activity);
                  setOpen(m);
                }}
              >
                <span className="teammate-face">
                  <Avatar member={m} size={52} />
                  {news && <span className="teammate-dot" data-testid="news-dot" aria-hidden="true" />}
                </span>
                <span className="teammate-name">{names.get(m.id)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <TeammateWeekSheet
          semester={semester}
          member={open}
          name={names.get(open.id) ?? open.display_name}
          onSeen={(latest) => markSeen(open.id, latest)}
          onChange={onChange}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/**
 * A teammate's week: their goals, as the cards you know from your own but read-only, and their latest update to cheer.
 * No points or attendance, and never their Only me goals (the server leaves those out).
 */
function TeammateWeekSheet({semester, member, name, onSeen, onChange, onClose}: {
  semester: string;
  member: GroupMember;
  name: string;
  onSeen: (latest: string | null | undefined) => void;
  onChange: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const live = useLiveQuery<TeammateWeek>(groupPaths.week(semester, member.id), CALM);
  const week = live.data && Array.isArray(live.data.goals) ? live.data : null;
  const latest = week?.latest ?? null;
  const {done, total} = weekProgress(week?.goals ?? []);

  // Newer news than the strip knew about counts as seen too, once it's on screen.
  const latestAt = latest?.created_at;
  useEffect(() => {
    if (latestAt) onSeen(latestAt);
  }, [latestAt, onSeen]);

  function cheer(item: FeedItem) {
    const cheered = !item.cheered;
    const flip = (data: TeammateWeek): TeammateWeek =>
      data.latest?.id === item.id ? {...data, latest: {...data.latest, cheered, cheers: data.latest.cheers + (cheered ? 1 : -1)}} : data;
    live.optimistic(flip, () => cheerUpdate(item.id, cheered)).then(onChange, (e: Error) => toast.error(e.message));
  }

  return (
    <Sheet open onClose={onClose} title={`${name}'s week`} description="Their goals and latest update. Only your group can see them.">
      {live.error && <ErrorMessage message={live.error} />}
      {!week ? (
        !live.error && <SkeletonRows count={2} label={`Loading ${name}'s week`} />
      ) : (
        <div className="teammate-week">
          <section aria-labelledby="teammate-goals">
            <div className="section-heading list-heading">
              <h3 id="teammate-goals">Goals this week</h3>
              {total > 0 && <span className="muted small">{done} of {total} done</span>}
            </div>
            {week.goals.length === 0 ? (
              <EmptyState icon={Target} title="No goals this week yet">
                When {name} shares a goal with the group, it shows up here.
              </EmptyState>
            ) : (
              <ul className="goal-list">
                {week.goals.map((g) => (
                  <li key={g.id}>
                    <GoalCard goal={g} today={todayCentral()} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="teammate-latest">
            <h3 id="teammate-latest" className="list-heading">Latest update</h3>
            {latest ? <LatestUpdate item={latest} name={name} onCheer={() => cheer(latest)} /> : <p className="muted">No updates yet.</p>}
          </section>
          <Button variant="secondary" asChild>
            <Link to={'/members/' + member.id} onClick={onClose}>
              View profile
            </Link>
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/** Their newest tick, new goal or finished goal, as the Activity feed says it, with the quiet cheer chip (T30). */
function LatestUpdate({item, name, onCheer}: {item: FeedItem; name: string; onCheer: () => void}) {
  return (
    <div className="panel teammate-latest">
      <p>
        {name} {activityText(item)} <strong>{item.goal_title}</strong>
      </p>
      {item.body && <p className="activity-note">{item.body}</p>}
      <p className="muted small">{relativeTime(item.created_at)}</p>
      <div className="reaction-bar" role="group" aria-label="Cheers">
        <CheerChip count={item.cheers} mine={item.cheered} name={item.display_name} onToggle={onCheer} />
      </div>
    </div>
  );
}
