import {useMemo, useState} from 'react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState, Field, PageHeader, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {Avatar, type DirectoryEntry} from '@/features/me/Profile';
import {GdSheet} from '@/features/officer/GdSheet';
import {gdRequestPaths, type GdRequest} from '@/features/gd/api';
import {GdRequestQueue} from '@/features/gd/GdRequestQueue';
import type {Standing} from '@/features/progress/Pace';
import type {GdStatus} from '@/features/progress/api';
import {api, withQuery} from '@/lib/api';
import {calendarDay, shortDate} from '@/lib/format';
import {ACTIVE, CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {Users} from 'lucide-react';

/** One member as an advisor sees them (Responsibilities.memberCard): identity, class, and this semester's points. */
type MemberCard = {
  id: string;
  display_name: string;
  has_photo: boolean;
  photo_revision?: string | null;
  cc_year: number | null;
  categories?: Record<string, Standing>;
  checkIns?: number;
  lastCheckIn?: string | null;
};
type Workspace = {
  roles: Array<{role: string; title: string; ends_on: string; grants: string[]}>;
  myMembers?: MemberCard[];
  advisors?: Array<{member_id: string; display_name: string; members: MemberCard[]}>;
  gd: boolean;
};

const CATEGORIES = ['Service', 'Brotherhood', 'Leadership'];

function PointsLine({card}: {card: MemberCard}) {
  if (!card.categories) return null;
  return (
    <span className="muted small">
      {CATEGORIES.map((c) => `${c} ${card.categories![c]?.earned ?? 0}/${card.categories![c]?.required ?? 0}`).join(' · ')}
      {' · '}
      {card.checkIns ?? 0} check-ins{card.lastCheckIn ? `, last ${shortDate(card.lastCheckIn)}` : ''}
    </span>
  );
}

function MemberRows({members, empty, actions}: {members: MemberCard[]; empty: string; actions?: (m: MemberCard) => React.ReactNode}) {
  if (members.length === 0) return <p className="muted">{empty}</p>;
  return (
    <ul className="member-list">
      {members.map((m) => (
        <li key={m.id} className="workspace-member">
          <Avatar member={m} size={40} />
          <span className="workspace-member-text">
            <strong>{m.display_name}</strong>
            {m.cc_year != null && <span className="muted small">CC {m.cc_year}</span>}
            <PointsLine card={m} />
          </span>
          {actions?.(m)}
        </li>
      ))}
    </ul>
  );
}

/**
 * "Your responsibilities" (docs/decisions.md D1): what a Head CCA, Class Candidate Advisor or GD role holder looks
 * after, and nothing wider. The server decides what's in it.
 */
export function WorkspacePage() {
  const {semester} = useSession();
  const live = useLiveQuery<Workspace>(withQuery('/api/me/workspace', semester ? {semesterId: semester} : {}), CALM);
  const data = live.data;
  return (
    <>
      <PageHeader title="Your responsibilities" back={{to: '/me', label: 'Me'}} description="What you look after this year. Roles change at the May elections." />
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={3} label="Loading your responsibilities" />}
      {data && data.roles.length === 0 && !data.advisors && (
        <EmptyState icon={Users} title="No responsibilities right now">
          An Admin or the Head CCA gives these roles. They end at the May elections.
        </EmptyState>
      )}
      {data && data.roles.length > 0 && (
        <Section title="Your roles">
          <ul className="workspace-roles">
            {data.roles.map((r) => (
              <li key={r.role}>
                <strong>{r.title}</strong> <span className="muted small">until {calendarDay(r.ends_on, {month: 'long', day: 'numeric', year: 'numeric'})}</span>
                <ul className="muted small">
                  {r.grants.map((g) => <li key={g}>{g}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {data?.myMembers && (
        <Section title="Your members">
          <MemberRows members={data.myMembers} empty="No one is assigned to you yet. The Head CCA assigns members to advisors." />
        </Section>
      )}
      {data?.advisors && <HeadCca advisors={data.advisors} onChange={live.refresh} />}
      {data?.gd && semester && <GdWork semester={semester} />}
    </>
  );
}

/** Head CCA: every advisor's members, appointing advisors, and assigning members to them. */
function HeadCca({advisors, onChange}: {advisors: NonNullable<Workspace['advisors']>; onChange: () => void}) {
  const directory = useLiveQuery<DirectoryEntry[]>('/api/members', ONCE);
  const people = useMemo(() => (Array.isArray(directory.data) ? directory.data : []).slice().sort((a, b) => a.display_name.localeCompare(b.display_name)), [directory.data]);
  const assigned = new Map(advisors.flatMap((a) => a.members.map((m) => [m.id, a.member_id] as const)));
  const advisorIds = new Set(advisors.map((a) => a.member_id));
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [newAdvisor, setNewAdvisor] = useState('');
  const [member, setMember] = useState('');
  const [advisor, setAdvisor] = useState('');

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      onChange();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Section title="Class Candidate Advisors">
        {advisors.length === 0 && <p className="muted">No advisors yet. Appoint one below.</p>}
        {advisors.map((a) => (
          <div key={a.member_id} className="subsection">
            <div className="row-with-action">
              <h3>{a.display_name}</h3>
              <Button
                variant="quiet"
                disabled={busy}
                onClick={async () => {
                  const yes = await confirm({
                    title: `Remove ${a.display_name} as an advisor?`,
                    body: 'Their members become unassigned, ready to give to another advisor.',
                    confirmLabel: 'Remove advisor',
                    tone: 'danger',
                  });
                  if (yes) await run(() => api.post('/api/workspace/advisors', {memberId: a.member_id, role: 'cca', hold: false}), 'Advisor removed');
                }}
              >
                Remove<span className="sr-only"> {a.display_name} as an advisor</span>
              </Button>
            </div>
            <MemberRows
              members={a.members}
              empty="No members yet."
              actions={(m) => (
                <Button variant="quiet" disabled={busy} onClick={() => void run(() => api.post('/api/workspace/assignments', {memberId: m.id, ccaId: null}), 'Unassigned')}>
                  Unassign<span className="sr-only"> {m.display_name}</span>
                </Button>
              )}
            />
          </div>
        ))}
      </Section>
      <Section title="Appoint an advisor">
        <form
          className="form-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (newAdvisor && (await run(() => api.post('/api/workspace/advisors', {memberId: newAdvisor, role: 'cca', hold: true}), 'Advisor appointed'))) setNewAdvisor('');
          }}
        >
          <Field label="Member" hint="They'll see their assigned members' names, class, points and attendance. Nothing else. It ends at the May elections.">
            <select value={newAdvisor} onChange={(e) => setNewAdvisor(e.target.value)} required>
              <option value="">Choose a member</option>
              {people.filter((p) => !advisorIds.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
          </Field>
          <Button disabled={busy || !newAdvisor}>Appoint advisor</Button>
        </form>
      </Section>
      {advisors.length > 0 && (
        <Section title="Assign a member">
          <form
            className="form-row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (member && advisor && (await run(() => api.post('/api/workspace/assignments', {memberId: member, ccaId: advisor}), 'Assigned'))) setMember('');
            }}
          >
            <Field label="Member">
              <select value={member} onChange={(e) => setMember(e.target.value)} required>
                <option value="">Choose a member</option>
                {people.filter((p) => !advisorIds.has(p.id)).map((p) => (
                  <option key={p.id} value={p.id}>{p.display_name}{assigned.has(p.id) ? ' (has an advisor)' : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Advisor">
              <select value={advisor} onChange={(e) => setAdvisor(e.target.value)} required>
                <option value="">Choose an advisor</option>
                {advisors.map((a) => <option key={a.member_id} value={a.member_id}>{a.display_name}</option>)}
              </select>
            </Field>
            <Button disabled={busy || !member || !advisor}>Assign</Button>
          </form>
        </Section>
      )}
    </>
  );
}

/** GD role: record each member's Gladiator Dash checklist and manage the activity list. */
function GdWork({semester}: {semester: string}) {
  const live = useLiveQuery<Array<{id: string; display_name: string; gd: GdStatus}>>(withQuery('/api/workspace/gd', {semesterId: semester}), CALM);
  const queue = useLiveQuery<GdRequest[]>(gdRequestPaths.queue(semester), ACTIVE);
  const [open, setOpen] = useState<{id: string; display_name: string; gd: GdStatus} | null>(null);
  const [search, setSearch] = useState('');
  const rows = (Array.isArray(live.data) ? live.data : []).filter((r) => r.display_name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <GdRequestQueue
        rows={Array.isArray(queue.data) ? queue.data : null}
        error={queue.error}
        refresh={() => {
          queue.refresh();
          live.refresh();
        }}
      />
      <Section title="Gladiator Dash">
        <Field label="Search members">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        {live.error && <ErrorMessage message={live.error} />}
        {!live.data && !live.error && <SkeletonRows count={4} label="Loading Gladiator Dash" />}
        {live.data && (
          <DataTable
            label="Gladiator Dash by member"
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {header: 'Member', primary: true, cell: (r) => r.display_name},
              {header: 'Calls', cell: (r) => `${r.gd.calls} of ${r.gd.callsRequired}`},
              {header: 'Activities', cell: (r) => `${r.gd.activitiesDone} of ${r.gd.activitiesRequired}`},
              {header: 'Status', cell: (r) => <Badge tone={r.gd.complete ? 'success' : 'neutral'}>{r.gd.complete ? 'Complete' : 'In progress'}</Badge>},
              {
                header: 'Actions',
                actions: true,
                cell: (r) => (
                  <Button variant="secondary" onClick={() => setOpen(r)}>
                    Record<span className="sr-only"> for {r.display_name}</span>
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Section>
      {open && (
        <GdSheet
          memberId={open.id}
          memberName={open.display_name}
          semester={semester}
          gd={open.gd}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            live.refresh();
          }}
        />
      )}
    </>
  );
}
