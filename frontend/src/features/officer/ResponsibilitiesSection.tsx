import {useMemo, useState} from 'react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {DataTable, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {DirectoryEntry} from '@/features/me/Profile';
import {api} from '@/lib/api';
import {calendarDay} from '@/lib/format';
import {CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';

type RoleKey = 'head_cca' | 'cca' | 'gd_marketing' | 'gd_logistics';
type Holder = {member_id: string; display_name: string; role: RoleKey; title: string; ends_on: string; expired: boolean; granted_by_name: string | null};
type Described = Record<RoleKey, {title: string; grants: string[]; notGranted: string}>;

/**
 * Head CCA, Class Candidate Advisors and the GD role (docs/decisions.md D1). These are not positions: they never make
 * someone an officer. The form shows exactly what a role grants before it's saved (the permission preview).
 */
export function ResponsibilitiesSection() {
  const {perms} = useSession();
  const canGrant = perms.can('positions');
  const live = useLiveQuery<{holders: Holder[]; roles: Described}>('/api/officer/responsibilities', CALM);
  const directory = useLiveQuery<DirectoryEntry[]>('/api/members', ONCE);
  const people = useMemo(() => (Array.isArray(directory.data) ? directory.data : []).slice().sort((a, b) => a.display_name.localeCompare(b.display_name)), [directory.data]);
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [role, setRole] = useState<RoleKey>('head_cca');
  const [endsOn, setEndsOn] = useState('');
  const holders = Array.isArray(live.data?.holders) ? live.data!.holders : [];
  const described = live.data?.roles && typeof live.data.roles === 'object' && 'cca' in live.data.roles ? live.data.roles : undefined;

  async function save(body: {memberId: string; role: RoleKey; hold: boolean; endsOn: string | null}, done: string) {
    setBusy(true);
    try {
      await api.post('/api/officer/responsibilities', body);
      toast.success(done);
      live.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Responsibilities">
      <p className="muted">
        Head CCA, Class Candidate Advisors and the GD role give someone a narrow set of tools under <strong>Me → Your responsibilities</strong>. They
        don't make anyone an officer, and they end at the May elections.
      </p>
      {live.error && <ErrorMessage message={live.error} />}
      {!live.data && !live.error && <SkeletonRows count={3} label="Loading responsibilities" />}
      {live.data && (
        <DataTable
          label="Who holds a responsibility"
          rows={holders}
          rowKey={(h) => h.member_id + h.role}
          empty={<p className="muted">No one holds one yet.</p>}
          columns={[
            {header: 'Member', primary: true, cell: (h) => h.display_name},
            {header: 'Role', cell: (h) => h.title},
            {header: 'Until', cell: (h) => (h.expired ? 'Ended ' : '') + calendarDay(h.ends_on, {month: 'short', day: 'numeric', year: 'numeric'})},
            {header: 'Given by', cell: (h) => h.granted_by_name ?? '—'},
            {
              header: 'Actions',
              actions: true,
              cell: (h) =>
                canGrant ? (
                  <Button
                    variant="quiet"
                    disabled={busy}
                    onClick={async () => {
                      const yes = await confirm({
                        title: `Remove ${h.display_name} as ${h.title}?`,
                        body: 'They lose these tools right away.' + (h.role === 'cca' || h.role === 'head_cca' ? ' Their members become unassigned.' : ''),
                        confirmLabel: 'Remove role',
                        tone: 'danger',
                      });
                      if (yes) await save({memberId: h.member_id, role: h.role, hold: false, endsOn: null}, 'Role removed');
                    }}
                  >
                    Remove<span className="sr-only"> {h.display_name} as {h.title}</span>
                  </Button>
                ) : null,
            },
          ]}
        />
      )}
      {canGrant && described && (
        <form
          className="form-stack responsibility-form"
          aria-label="Give a responsibility"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({memberId, role, hold: true, endsOn: endsOn || null}, 'Role given')) {
              setMemberId('');
              setEndsOn('');
            }
          }}
        >
          <h3>Give a responsibility</h3>
          <Field label="Member">
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} required>
              <option value="">Choose a member</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value as RoleKey)}>
              {(Object.keys(described) as RoleKey[]).map((k) => <option key={k} value={k}>{described[k].title}</option>)}
            </select>
          </Field>
          <Field label="Until" optional hint="Leave blank to end on May 31, at the elections.">
            <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </Field>
          <div className="permission-preview" role="note" aria-label="What this role gives">
            <strong>{described[role].title} can:</strong>
            <ul>
              {described[role].grants.map((g) => <li key={g}>{g}</li>)}
            </ul>
            <p className="muted small">Not included: {described[role].notGranted}.</p>
          </div>
          <Button disabled={busy || !memberId}>Give role</Button>
        </form>
      )}
    </Section>
  );
}
