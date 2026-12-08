import {useState} from 'react';
import {ChevronRight, Plus, UserPlus, Users} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ChallengeBoard} from '@/features/group/Challenges';
import {PublishChallenge} from '@/features/group/PublishChallenge';
import {GroupPage, type GroupView} from '@/features/group/GroupPage';
import {ChallengeHistory, LeadershipAudit} from '@/features/group/History';
import {approvePlacement, declinePlacement, groupPaths, type PendingPlacement} from '@/features/group/api';
import {ccLabel} from '@/features/me/Profile';
import {ApiError, api} from '@/lib/api';
import {shortDate} from '@/lib/format';
import {ACTIVE, CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {Link} from '@/lib/router';

/**
 * The Group area. Members get the Group tab (goals, activity, challenges). Leadership Officers also get the
 * Leadership Portal at /group/portal, which manages groups and challenges and never shows anyone's goals.
 */
export function Leadership({semester, path}: {semester: string; path: string}) {
  const permission = useLiveQuery<{manager: boolean}>('/api/leadership/' + semester + '/access', ONCE);
  const manager = !!permission.data?.manager;

  if (path === '/group/portal' && manager)
    return (
      <>
        <PageHeader
          title="Leadership Portal"
          description="Manage group assignments and publish challenges. This view never shows any group's personal goals or photos."
          back={{to: '/group', label: 'My Group'}}
        />
        <Management semester={semester} />
        <ChallengeBoard semester={semester} manager={manager} />
        <ChallengeHistory semester={semester} />
        <LeadershipAudit semester={semester} />
      </>
    );

  const view: GroupView = path === '/group/activity' ? 'activity' : path === '/group/challenges' ? 'challenges' : 'goals';
  return <GroupPage semester={semester} view={view} manager={manager} />;
}

type GroupRow = {id: string; name: string; member_id: string | null; display_name: string | null};

/**
 * Members who asked to join a group, oldest first. Each is placed or declined right here: pick a group and
 * confirm, or decline with an optional note the member sees. Shown above the less frequent group tools.
 */
function PendingPlacements({semester, groups, onPlaced}: {semester: string; groups: GroupRow[]; onPlaced: () => void}) {
  const live = useLiveQuery<PendingPlacement[]>(groupPaths.placements(semester), ACTIVE);
  const pending = Array.isArray(live.data) ? live.data : [];
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<PendingPlacement | null>(null);
  const [error, setError] = useState('');
  const toast = useToast();
  // Two members can share a chosen name; the roster name and class tell them apart.
  const shared = new Set(pending.map((p) => p.name).filter((n, i, all) => all.indexOf(n) !== i));

  async function decide(p: PendingPlacement, action: () => Promise<unknown>, success: string): Promise<boolean> {
    setBusy(p.id);
    setError('');
    try {
      await action();
      toast.success(success);
      onPlaced();
      return true;
    } catch (e) {
      // 409: another officer decided first, or the member withdrew. Refresh to show what happened.
      if (e instanceof ApiError && e.status === 409) toast.error((e as Error).message);
      else setError((e as Error).message);
      return e instanceof ApiError && e.status === 409;
    } finally {
      setBusy(null);
      live.refresh();
    }
  }

  return (
    <section className="panel" aria-labelledby="placements-heading">
      <div className="section-heading">
        <h2 id="placements-heading">
          Waiting for a group {pending.length > 0 && <Badge tone="warning">{pending.length}</Badge>}
        </h2>
      </div>
      {live.error && <ErrorMessage message={live.error} />}
      {!live.data && !live.error && <SkeletonRows count={1} label="Loading requests" />}
      {live.data && pending.length === 0 && <p className="muted">No one is waiting. New requests show up here.</p>}
      {pending.length > 0 && groups.length === 0 && <p className="notice">Create a group below before placing members.</p>}
      {error && <ErrorMessage message={error} />}
      <ul className="placement-list">
        {pending.map((p) => {
          const group = choice[p.id] ?? groups[0]?.id ?? '';
          const label = [p.name !== p.display_name || shared.has(p.name) ? p.display_name : null, ccLabel(p.cc_year), `asked ${shortDate(p.requested_at)}`]
            .filter(Boolean)
            .join(' · ');
          return (
            <li key={p.id} className="placement-row">
              <div className="placement-who">
                <strong>{p.name}</strong>
                <span className="muted small">{label}</span>
              </div>
              <form
                className="placement-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = groups.find((g) => g.id === group)?.name ?? 'the group';
                  void decide(p, () => approvePlacement(p.id, group), `${p.name} placed in ${name}`);
                }}
              >
                <label className="sr-only" htmlFor={'place-' + p.id}>
                  Group for {p.name}
                </label>
                <select id={'place-' + p.id} value={group} disabled={groups.length === 0} onChange={(e) => setChoice({...choice, [p.id]: e.target.value})}>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <Button disabled={busy === p.id || !group}>
                  Place<span className="sr-only"> {p.name}</span>
                </Button>
                <Button type="button" variant="ghost" disabled={busy === p.id} onClick={() => setDeclining(p)}>
                  Decline<span className="sr-only"> {p.name}</span>
                </Button>
              </form>
            </li>
          );
        })}
      </ul>
      {declining && (
        <Sheet open onClose={() => setDeclining(null)} title={`Decline ${declining.name}'s request?`} description={`${declining.name} sees this decision on their Group tab and can ask again.`}>
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get('note') ?? '').trim() || null;
              const p = declining;
              if (await decide(p, () => declinePlacement(p.id, note), 'Request declined')) setDeclining(null);
            }}
          >
            <Field label="Note to the member" optional hint="For example: groups are full this semester; ask again in January.">
              <textarea name="note" rows={3} maxLength={500} />
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setDeclining(null)}>
                Cancel
              </Button>
              <Button disabled={busy === declining.id}>Decline request</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </section>
  );
}

/** Leadership Officer tools: create groups, assign members, publish challenges. */
function Management({semester}: {semester: string}) {
  const base = '/api/leadership/' + semester;
  const groups = useLiveQuery<GroupRow[]>(base + '/groups', CALM);
  const roster = useLiveQuery<Array<{id: string; display_name: string}>>(base + '/roster', ONCE);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'group' | 'assign' | null>(null);
  const [error, setError] = useState('');
  const rows = Array.isArray(groups.data) ? groups.data : [];
  const unique = Array.from(new Map(rows.map((g) => [g.id, g])).values());
  const [viewing, setViewing] = useState<string | null>(null);
  const membersOf = (id: string) => rows.filter((x) => x.id === id).map((x) => x.display_name).filter(Boolean) as string[];

  async function save(path: string, body: unknown, success: string) {
    setBusy(true);
    setError('');
    try {
      await api.post(base + path, body);
      groups.refresh();
      toast.success(success);
      setPanel(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function open(next: 'group' | 'assign') {
    setError('');
    setPanel(next);
  }

  return (
    <>
      <PendingPlacements
        semester={semester}
        groups={unique}
        onPlaced={() => {
          groups.refresh();
        }}
      />
      <section className="panel" aria-labelledby="groups-heading">
        <div className="section-heading">
          <h2 id="groups-heading">Groups</h2>
          <div className="button-row">
            <Button onClick={() => open('group')}>
              <Plus size={18} aria-hidden="true" />
              Create group
            </Button>
            <Button variant="outline" disabled={unique.length === 0} onClick={() => open('assign')}>
              <UserPlus size={17} aria-hidden="true" />
              Assign a member
            </Button>
          </div>
        </div>
        {(groups.error || roster.error) && <ErrorMessage message={groups.error || roster.error} />}
        {!groups.data && !groups.error && <SkeletonRows count={2} label="Loading groups" />}
        {groups.data && unique.length === 0 && (
          <EmptyState icon={Users} title="No groups yet">
            Create a group, then assign members to it. Challenges can be published once at least one member is in a group.
          </EmptyState>
        )}
        <ul className="group-roster">
          {unique.map((g) => (
            <li key={g.id}>
              {/* The whole row opens the group: who's in it, with links to their profiles (mobile-ux-plan item 5). */}
              <button type="button" className="group-roster-open" onClick={() => setViewing(g.id)}>
                <strong>{g.name}</strong>
                <span className="muted">{membersOf(g.id).join(', ') || 'No members yet'}</span>
                <Badge>{membersOf(g.id).length} {membersOf(g.id).length === 1 ? 'member' : 'members'}</Badge>
                <ChevronRight size={18} aria-hidden="true" className="row-chevron" />
              </button>
            </li>
          ))}
        </ul>
        {viewing && (
          <Sheet open onClose={() => setViewing(null)} title={unique.find((g) => g.id === viewing)?.name ?? 'Group'}
            description="Members of this group. Their goals and photos stay private to the group.">
            <ul className="member-list">
              {rows.filter((r) => r.id === viewing && r.member_id).map((r) => (
                <li key={r.member_id!} className="group-member-row">
                  <Link className="member-row" to={'/members/' + r.member_id}>
                    <span className="member-text"><strong>{r.display_name}</strong><span className="muted small">See profile</span></span>
                  </Link>
                  {unique.length > 1 && (
                    <label className="move-to">
                      <span className="sr-only">Move {r.display_name} to</span>
                      <select
                        value=""
                        disabled={busy}
                        onChange={(e) => {
                          if (e.target.value) void save('/assign', {memberId: r.member_id, groupId: e.target.value}, `${r.display_name} moved`);
                        }}
                      >
                        <option value="">Move to…</option>
                        {unique.filter((g) => g.id !== viewing).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                    </label>
                  )}
                </li>
              ))}
            </ul>
            {rows.filter((r) => r.id === viewing && r.member_id).length === 0 && <p className="muted">No one is in this group yet. Use Assign a member.</p>}
          </Sheet>
        )}
      </section>

      <PublishChallenge semester={semester} disabled={!rows.some((g) => g.display_name)} />

      {panel === 'group' && (
        <Sheet open onClose={() => setPanel(null)} title="Create group">
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save('/groups', {name: new FormData(e.currentTarget).get('name')}, 'Group created');
            }}
          >
            <Field label="Group name" error={error}>
              <input name="name" maxLength={80} required />
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setPanel(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>Create group</Button>
            </footer>
          </form>
        </Sheet>
      )}
      {panel === 'assign' && (
        <Sheet open onClose={() => setPanel(null)} title="Assign a member" description="A member belongs to one group per semester. Assigning again moves them. Challenges already published keep the group they had then.">
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save('/assign', {memberId: f.get('member'), groupId: f.get('group')}, 'Member assigned');
            }}
          >
            <Field label="Member">
              <select name="member" required defaultValue="">
                <option value="" disabled>
                  Select a member
                </option>
                {roster.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Group" error={error}>
              <select name="group" required>
                {unique.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Field>
            <footer className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setPanel(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>Assign member</Button>
            </footer>
          </form>
        </Sheet>
      )}
    </>
  );
}
