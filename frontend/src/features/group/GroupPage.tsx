import {useState} from 'react';
import {Archive, CalendarDays, Check, Heart, MessageCircle, MoreHorizontal, Pencil, Plus, RotateCcw, Target, Trophy, Users} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, PageHeader, Section, SkeletonRows, TabLinks} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {
  cheerUpdate,
  commentOnGoal,
  createGoal,
  editGoal,
  goalFraction,
  goalProgressText,
  groupPaths,
  logProgress,
  setGoalArchived,
  setGoalCompleted,
  type ArchivedGoal,
  type FeedItem,
  type GroupGoal,
  type GroupHome,
  type NewGoal,
} from '@/features/group/api';
import {ChallengeBoard} from '@/features/group/Challenges';
import {GoalPhotos} from '@/features/group/GoalPhotos';
import {AddGoalSheet, EditGoalSheet, GOAL_IDEAS, LogSheet} from '@/features/group/GoalSheets';
import {ChallengeHistory, GroupProgress} from '@/features/group/History';
import {JoinGroup} from '@/features/group/JoinGroup';
import {Avatar} from '@/features/me/Profile';
import {calendarDay, relativeTime} from '@/lib/format';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {PostComposer, PostItem, postPaths, type GroupPost} from '@/features/group/GroupPosts';
import {useGroupUnread, useMarkPostsSeen} from '@/features/group/unread';

export type GroupView = 'goals' | 'activity' | 'challenges';

/**
 * The Group tab. Three views, each with its own address:
 * Goals (set a goal, log progress in one tap), Activity (what the group has been doing, with cheers),
 * and Challenges (the weekly group challenge). Goals are private to the group and never affect points.
 */
export function GroupPage({semester, view, manager}: {semester: string; view: GroupView; manager: boolean}) {
  const live = useLiveQuery<GroupHome>(groupPaths.home(semester));
  const unread = useGroupUnread().count;
  const data = live.data && typeof live.data.assigned === 'boolean' ? live.data : null;
  const feed = Array.isArray(data?.feed) ? data!.feed! : [];

  return (
    <>
      <PageHeader
        title="My Group"
        description="Set goals, log progress and cheer each other on. Only your group sees this, and it never changes your points."
        actions={
          manager && (
            <Button variant="outline" asChild>
              <Link to="/group/portal">Leadership Portal</Link>
            </Button>
          )
        }
      />
      {data?.assigned && data.group && (
        <h2 className="group-name">
          {data.group.name}
          <span className="muted small"> · {data.members?.length ?? 0} {data.members?.length === 1 ? 'member' : 'members'}</span>
        </h2>
      )}
      {data?.assigned && data.members && (
        <ul className="group-avatars" aria-label="Group members">
          {data.members.map((m) => (
            <li key={m.id}>
              <Link to={'/members/' + m.id}>
                <Avatar member={m} size={40} />
                <span>{m.display_name.split(' ')[0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <TabLinks
        label="Group sections"
        tabs={[
          {to: '/group', label: 'Goals', active: view === 'goals'},
          {to: '/group/activity', label: 'Activity', active: view === 'activity', count: view === 'activity' ? 0 : unread},
          {to: '/group/challenges', label: 'Challenges', active: view === 'challenges'},
        ]}
      />
      {live.error && <ErrorMessage message={live.error} />}

      {view === 'challenges' ? (
        <>
          <ChallengeBoard semester={semester} memberId={data?.memberId} manager={manager} />
          <ChallengeHistory semester={semester} />
        </>
      ) : !data ? (
        !live.error && <SkeletonRows count={3} label="Loading your group" />
      ) : !data.assigned ? (
        <JoinGroup semester={semester} placement={data.placement} refresh={live.refresh} />
      ) : view === 'activity' ? (
        <ActivityFeed semester={semester} feed={feed} memberId={data.memberId} refresh={live.refresh} />
      ) : (
        <Goals semester={semester} goals={Array.isArray(data.goals) ? data.goals : []} refresh={live.refresh} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ goals */

type Panel = {kind: 'add'; start?: NewGoal} | {kind: 'edit'; goal: GroupGoal} | {kind: 'log'; goal: GroupGoal} | null;

function Goals({semester, goals, refresh}: {semester: string; goals: GroupGoal[]; refresh: () => void}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  // Open goals first, so the first card's Log button is the screen's main action; finished ones follow.
  const mine = goals.filter((g) => g.mine).sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at));
  const hasOpenGoal = mine.some((g) => !g.completed_at);
  const theirs = goals.filter((g) => !g.mine);

  /** Runs a change and refreshes. Returns '' on success or the error message for a form to show. */
  async function run(action: () => Promise<unknown>, success: string): Promise<string> {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      refresh();
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  /** For buttons on a card, where there is no form to show an error in. */
  async function quick(action: () => Promise<unknown>, success: string) {
    const failed = await run(action, success);
    if (failed) toast.error(failed);
  }

  async function archive(goal: GroupGoal) {
    const yes = await confirm({
      title: 'Archive this goal?',
      body: `"${goal.title}" and its activity are hidden from your group. Nothing is deleted, and you can restore it from Archived goals.`,
      confirmLabel: 'Archive',
    });
    if (yes) await quick(() => setGoalArchived(goal.id, true), 'Archived');
  }

  return (
    <>
      <section aria-labelledby="my-goals">
        <div className="section-heading list-heading">
          <h2 id="my-goals">My goals</h2>
          <span className="button-row">
            {/* Was a fourth tab; on phones it wrapped to a second row (mobile-ux-plan item 7). */}
            <Button asChild variant="ghost">
              <Link to="/group/month">
                <CalendarDays size={18} aria-hidden="true" />
                My month
              </Link>
            </Button>
            <Button variant={hasOpenGoal ? 'outline' : 'default'} onClick={() => setPanel({kind: 'add'})}>
              <Plus size={18} aria-hidden="true" />
              Add a goal
            </Button>
          </span>
        </div>
        {mine.length === 0 && (
          <EmptyState icon={Target} title="Set your first goal">
            A title is all it takes. Tap an idea to start from it, or add your own.
            <span className="idea-row">
              {GOAL_IDEAS.map((idea) => (
                <button key={idea.label} type="button" className="chip" onClick={() => setPanel({kind: 'add', start: idea})}>
                  {idea.label}
                </button>
              ))}
            </span>
          </EmptyState>
        )}
        <ul className="goal-list">
          {mine.map((g) => (
            <li key={g.id}>
              <GoalCard
                goal={g}
                busy={busy}
                onLogOne={() => void quick(() => logProgress(g.id, 1, null), g.kind === 'DONE' ? 'Marked done' : 'Logged +1')}
                onLogMore={() => setPanel({kind: 'log', goal: g})}
                onEdit={() => setPanel({kind: 'edit', goal: g})}
                onComplete={(on) => void quick(() => setGoalCompleted(g.id, on), on ? 'Goal completed' : 'Goal reopened')}
                onArchive={() => void archive(g)}
              />
            </li>
          ))}
        </ul>
      </section>

      <GroupProgress semester={semester} />

      <section aria-labelledby="group-goals">
        <h2 id="group-goals" className="list-heading">
          Group goals
        </h2>
        {theirs.length === 0 ? (
          <p className="muted">No one else in your group has set a goal yet.</p>
        ) : (
          <ul className="goal-list">
            {theirs.map((g) => (
              <li key={g.id}>
                <GoalCard goal={g} busy={busy} onEncourage={(body) => run(() => commentOnGoal(g.id, body), 'Comment posted')} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <ArchivedGoals semester={semester} onRestore={(id) => void quick(() => setGoalArchived(id, false), 'Restored')} busy={busy} />

      {panel?.kind === 'add' && (
        <AddGoalSheet
          start={panel.start}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (goal) => {
            const failed = await run(() => createGoal(semester, goal), 'Goal added');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
      {panel?.kind === 'edit' && (
        <EditGoalSheet
          goal={panel.goal}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (edit) => {
            const failed = await run(() => editGoal(panel.goal.id, edit), 'Goal saved');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
      {panel?.kind === 'log' && (
        <LogSheet
          goal={panel.goal}
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (amount, note) => {
            const failed = await run(() => logProgress(panel.goal.id, amount, note), amount > 0 ? `Logged +${amount}` : 'Progress corrected');
            if (!failed) setPanel(null);
            return failed;
          }}
        />
      )}
    </>
  );
}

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
function GoalCard({goal: g, busy, onEncourage, ...own}: {goal: GroupGoal; busy: boolean; onEncourage?: (body: string) => Promise<string>} & Partial<OwnActions>) {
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
            <Button variant="outline" disabled={busy} onClick={own.onLogMore}>
              Log more or add a note
            </Button>
          )}
          <Button variant="ghost" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={18} aria-hidden="true" />
            More
          </Button>
        </div>
      )}
      {g.mine && menu && (
        <div className="goal-menu">
          <Button variant="ghost" onClick={own.onEdit}>
            <Pencil size={16} aria-hidden="true" />
            Edit
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => own.onComplete?.(!done)}>
            {done ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
            {done ? 'Reopen' : 'Mark complete'}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={own.onArchive}>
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
            <Button variant="outline" onClick={() => setWriting(true)}>
              <MessageCircle size={17} aria-hidden="true" />
              Encourage
            </Button>
          </div>
        ))}
    </article>
  );
}

/** Your own archived goals, shown only when you have some, so one can be brought back. */
function ArchivedGoals({semester, onRestore, busy}: {semester: string; onRestore: (id: string) => void; busy: boolean}) {
  const [open, setOpen] = useState(false);
  const live = useLiveQuery<ArchivedGoal[]>(open ? groupPaths.archived(semester) : null);
  const rows = Array.isArray(live.data) ? live.data : [];
  return (
    <details className="archived-goals" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Archived goals</summary>
      {live.error && <ErrorMessage message={live.error} />}
      {live.data && rows.length === 0 && <p className="muted">You have no archived goals.</p>}
      <ul className="entry-log">
        {rows.map((g) => (
          <li key={g.id} className="row-with-action">
            <div>
              <strong>{g.title}</strong>
              <div className="muted small">{g.target === null ? `${g.progress} logged` : `${g.progress} of ${g.target}`}</div>
            </div>
            <Button variant="outline" disabled={busy} onClick={() => onRestore(g.id)}>
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/* ------------------------------------------------------------------ activity */

/** What a feed entry says, e.g. "logged 2 on Read 3 books". */
function activityText(item: FeedItem): string {
  switch (item.kind) {
    case 'CREATED':
      return 'set a new goal:';
    case 'COMPLETED':
      return 'completed';
    case 'PROGRESS':
      if (item.goal_kind === 'DONE') return 'finished';
      return (item.delta ?? 0) < 0 ? `corrected progress (${item.delta}) on` : `logged ${item.delta ?? 1} on`;
    default:
      return 'commented on';
  }
}

/**
 * The group's shared space: posts from members (mobile-ux-plan item 4) and goal activity, newest first. Refreshes
 * itself every few seconds while open, so new posts appear without reloading.
 */
function ActivityFeed({semester, feed, memberId, refresh}: {semester: string; feed: FeedItem[]; memberId: string; refresh: () => void}) {
  const postsLive = useLiveQuery<GroupPost[]>(postPaths.list(semester));
  const posts = Array.isArray(postsLive.data) ? postsLive.data : [];
  // Opening Activity (and each newer post while it's open) clears the dot on the Group tab.
  useMarkPostsSeen(Array.isArray(postsLive.data) ? posts[0]?.id ?? 'none' : undefined);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function cheer(item: FeedItem) {
    setBusy(true);
    try {
      await cheerUpdate(item.id, !item.cheered);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  type Entry = {kind: 'post'; at: string; post: GroupPost} | {kind: 'activity'; at: string; item: FeedItem};
  const entries: Entry[] = [
    ...posts.map((post): Entry => ({kind: 'post', at: post.created_at, post})),
    ...feed.map((item): Entry => ({kind: 'activity', at: item.created_at, item})),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (entries.length === 0)
    return (
      <>
      <Section title="Group activity">
        <PostComposer semester={semester} onPosted={postsLive.refresh} />
      </Section>
      <EmptyState
        icon={Trophy}
        title="No activity yet"
        action={
          <Button asChild>
            <Link to="/group">Set a goal</Link>
          </Button>
        }
      >
        When someone in your group posts, sets a goal, logs progress or leaves a comment, it shows up here.
      </EmptyState>
      </>
    );

  return (
    <Section title="Group activity">
      <PostComposer semester={semester} onPosted={postsLive.refresh} />
      <ol className="activity">
        {entries.map((entry) => entry.kind === 'post' ? (
          <PostItem key={'p' + entry.post.id} post={entry.post} onChange={postsLive.refresh} />
        ) : ((item) => (
          <li key={item.id} className={'activity-item activity-' + item.kind.toLowerCase()}>
            <Link to={'/members/' + item.member_id} className="activity-avatar" aria-hidden="true" tabIndex={-1}>
              <Avatar member={{id: item.member_id, display_name: item.display_name, has_photo: item.has_photo, photo_revision: item.photo_revision}} size={40} />
            </Link>
            <div className="activity-body">
              <p>
                <Link to={'/members/' + item.member_id} className="activity-name"><strong>{item.member_id === memberId ? 'You' : item.display_name}</strong></Link>{' '}
                {activityText(item)} <strong>{item.goal_title}</strong>
                {item.kind === 'COMPLETED' && <Trophy size={15} aria-hidden="true" className="activity-trophy" />}
              </p>
              {item.body && <p className="activity-note">{item.body}</p>}
              <p className="muted small">
                {relativeTime(item.created_at)}
                {item.kind === 'PROGRESS' && item.goal_kind === 'COUNT' && item.goal_target !== null ? ` · now ${item.goal_progress} of ${item.goal_target}` : ''}
              </p>
            </div>
            <button
              type="button"
              className={'cheer' + (item.cheered ? ' cheered' : '')}
              aria-pressed={item.cheered}
              aria-label={`${item.cheered ? 'Remove your cheer' : 'Cheer'} for ${item.display_name}, ${item.cheers} so far`}
              disabled={busy}
              onClick={() => void cheer(item)}
            >
              <Heart size={18} aria-hidden="true" />
              <span aria-hidden="true">{item.cheers}</span>
            </button>
          </li>
        ))(entry.item))}
      </ol>
    </Section>
  );
}
