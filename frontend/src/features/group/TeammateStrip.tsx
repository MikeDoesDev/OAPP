import {useEffect, useState} from 'react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Segmented, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {cheerUpdate, groupPaths, type FeedItem, type GroupMember, type TeammateWeek} from '@/features/group/api';
import {MemberGlance} from '@/features/group/SemesterGlance';
import {TeammateTracker} from '@/features/group/Tracker';
import {activityText} from '@/features/group/feedModel';
import {CheerChip} from '@/features/group/Reactions';
import {hasNews, stripNames, teammates, useTeammatesSeen} from '@/features/group/teammates';
import {Avatar} from '@/features/me/Profile';
import {relativeTime} from '@/lib/format';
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

/** The sheet's two tabs: their week (tracker cards and latest update), or their semester at a glance (T33). */
type SheetTab = 'week' | 'semester';
const SHEET_TABS: Array<{value: SheetTab; label: string}> = [
  {value: 'week', label: 'This week'},
  {value: 'semester', label: 'Semester'},
];

/**
 * A teammate's week: their goals this week, with units, weekly boxes and deadlines, and their latest update to cheer;
 * or, on the Semester tab, all their goals by week. No points or attendance, and never their Only me goals (the
 * server leaves those out).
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
  const [tab, setTab] = useState<SheetTab>('week');
  const live = useLiveQuery<TeammateWeek>(groupPaths.week(semester, member.id), CALM);
  const week = live.data && 'latest' in live.data ? live.data : null;
  const latest = week?.latest ?? null;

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
          <div className="teammate-tabs">
            <Segmented label={`View ${name}'s`} value={tab} options={SHEET_TABS} onChange={setTab} />
          </div>
          {tab === 'week' ? (
            <>
              <section aria-labelledby="teammate-goals">
                <h3 id="teammate-goals" className="list-heading">Goals</h3>
                <TeammateTracker semester={semester} member={member.id} name={name} />
              </section>
              <section aria-labelledby="teammate-latest">
                <h3 id="teammate-latest" className="list-heading">Latest update</h3>
                {latest ? <LatestUpdate item={latest} name={name} onCheer={() => cheer(latest)} /> : <p className="muted">No updates yet.</p>}
              </section>
            </>
          ) : (
            <section aria-labelledby="teammate-semester">
              <h3 id="teammate-semester" className="list-heading">Semester at a glance</h3>
              <MemberGlance semester={semester} member={member.id} name={name} />
            </section>
          )}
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

/** Their newest log, new goal or finished goal, as the Activity feed says it, with the quiet cheer chip (T30). */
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
