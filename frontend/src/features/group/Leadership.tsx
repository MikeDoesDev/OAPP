import {useState} from 'react';
import {Plus, UserPlus, Users} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ChallengeBoard, PublishChallenge} from '@/features/group/Challenges';
import {GroupPage, type GroupView} from '@/features/group/GroupPage';
import {ChallengeHistory, LeadershipAudit} from '@/features/group/History';
import {api} from '@/lib/api';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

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

type GroupRow = {id: string; name: string; display_name: string | null};

/** Leadership Officer tools: create groups, assign members, publish challenges. */
function Management({semester}: {semester: string}) {
  const base = '/api/leadership/' + semester;
  const groups = useLiveQuery<GroupRow[]>(base + '/groups');
  const roster = useLiveQuery<Array<{id: string; display_name: string}>>(base + '/roster', ONCE);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'group' | 'assign' | null>(null);
  const [error, setError] = useState('');
  const rows = Array.isArray(groups.data) ? groups.data : [];
  const unique = Array.from(new Map(rows.map((g) => [g.id, g])).values());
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
              <strong>{g.name}</strong>
              <span className="muted">{membersOf(g.id).join(', ') || 'No members yet'}</span>
              <Badge>{membersOf(g.id).length} {membersOf(g.id).length === 1 ? 'member' : 'members'}</Badge>
            </li>
          ))}
        </ul>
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
