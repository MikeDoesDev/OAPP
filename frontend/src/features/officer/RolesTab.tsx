import {useState, type FormEvent} from 'react';
import {ShieldCheck} from 'lucide-react';
import {useSession} from '@/app/session';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {changeRole, setPosition, toolsPaths, type Position, type RoleMember} from './toolsApi';

/**
 * Positions (Admin, President, …) and access. Holding a position gives officer access. Admin-only once an Admin
 * exists: positions and officer access. Any officer can appoint the semester's Leadership Officers.
 */
export function RolesTab({semester}: {semester: string}) {
  const live = useLiveQuery<RoleMember[]>(toolsPaths.roles(semester));
  const catalog = useLiveQuery<Position[]>(toolsPaths.positions, ONCE);
  const {member, semesterClosed, canAdmin, perms} = useSession();
  const confirm = useConfirm();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<RoleMember | null>(null);
  const rows = Array.isArray(live.data) ? live.data : null;
  const positions = Array.isArray(catalog.data) ? catalog.data : [];
  const titleOf = (key: string) => positions.find((p) => p.key === key)?.title ?? key;
  const officerCount = rows?.filter((r) => r.active && r.role === 'officer').length ?? 0;
  const noAdmin = member.adminExists === false;

  async function change(row: RoleMember, role: 'officer' | 'leadership', grant: boolean) {
    const label = role === 'officer' ? 'officer' : 'Leadership Officer';
    const held = row.positions ?? [];
    if (
      !(await confirm({
        title: `${grant ? 'Grant' : 'Revoke'} ${label} access for ${row.display_name}?`,
        body:
          role === 'officer'
            ? grant
              ? 'Officer access applies across semesters. Changes are recorded in audit history.'
              : `Officer access applies across semesters.${held.length ? ` Their positions (${held.map(titleOf).join(', ')}) are removed with it.` : ''} Changes are recorded in audit history.`
            : 'This appointment applies only to the selected semester.',
        confirmLabel: grant ? 'Grant access' : 'Revoke access',
        tone: grant ? 'default' : 'danger',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await changeRole(row.id, role, semester, grant);
      toast.success(grant ? 'Access granted' : 'Access revoked');
      if (row.id === member.id && role === 'officer' && !grant) {
        window.location.assign('/progress');
        return;
      }
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function makeMeAdmin() {
    if (
      !(await confirm({
        title: 'Make yourself Admin?',
        body: 'From then on only Admins can assign positions, change officer access and settings, close semesters and read the audit history. An Admin can only be removed by stepping down.',
        confirmLabel: 'Make me Admin',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await setPosition(member.id, 'admin', true);
      toast.success('You are Admin');
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Section title="Positions and access">
      <p className="muted">
        Positions show on profiles and in the directory, and each one comes with officer access. Leadership Officers manage groups and challenges for
        this semester. Keep at least one active officer.
      </p>
      {noAdmin && canAdmin && (
        <div className="panel notice-panel" role="note">
          <p>
            <ShieldCheck size={17} aria-hidden="true" /> <strong>Nobody is Admin yet.</strong> Until someone is, every officer can assign positions,
            change officer access and settings, close semesters and read the audit history.
          </p>
          <Button disabled={busy} onClick={() => void makeMeAdmin()}>
            Make me Admin
          </Button>
        </div>
      )}
      {!canAdmin && (
        <p className="muted small">
          Only an Admin can change officer access{perms.can('positions') ? ' or make someone Admin' : ' or assign positions'}.
          {perms.can('roster') ? ' You can appoint Leadership Officers.' : ''}
        </p>
      )}
      <Field label="Find a member">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      {(error || live.error) && <ErrorMessage message={error || live.error!} />}
      {!rows && !live.error && <SkeletonRows label="Loading roles" />}
      {rows && (
        <DataTable
          label="Positions and access"
          rows={rows.filter((r) => r.display_name.toLowerCase().includes(search.toLowerCase()))}
          rowKey={(r) => r.id}
          empty={<EmptyState title="No matching members" />}
          columns={[
            {
              header: 'Member',
              primary: true,
              cell: (r) => (
                <>
                  <strong>{r.display_name}</strong>
                  {!r.active && <Badge>Inactive</Badge>}
                </>
              ),
            },
            {
              header: 'Positions',
              cell: (r) =>
                r.positions?.length ? (
                  <span className="badge-row">
                    {r.positions.map((key) => (
                      <Badge key={key} tone={key === 'admin' ? 'brand' : 'neutral'}>
                        {titleOf(key)}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="muted small">None</span>
                ),
            },
            {header: 'Officer', cell: (r) => <Badge>{r.role === 'officer' ? 'Officer' : 'Member'}</Badge>},
            {header: 'Leadership', cell: (r) => <Badge>{r.leadership ? 'Leadership Officer' : 'Not appointed'}</Badge>},
            {
              header: 'Actions',
              actions: true,
              cell: (r) => {
                const isAdmin = r.positions?.includes('admin') ?? false;
                return (
                  <>
                    {perms.can('positions') && (
                      <Button variant="outline" disabled={busy || (!r.active && !r.positions?.length)} onClick={() => setEditing(r)}>
                        Edit positions
                      </Button>
                    )}
                    {canAdmin && (
                      <Button
                        variant="outline"
                        disabled={busy || (!r.active && r.role !== 'officer') || (r.active && r.role === 'officer' && officerCount <= 1) || (r.role === 'officer' && isAdmin)}
                        title={r.role === 'officer' && isAdmin ? 'Admins keep officer access. Only they can step down from Admin.' : undefined}
                        onClick={() => void change(r, 'officer', r.role !== 'officer')}
                      >
                        {r.role === 'officer' ? 'Revoke officer' : 'Grant officer'}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={busy || semesterClosed || !perms.can('roster') || (!r.active && !r.leadership)}
                      onClick={() => void change(r, 'leadership', !r.leadership)}
                    >
                      {r.leadership ? 'Revoke leadership' : 'Grant leadership'}
                    </Button>
                  </>
                );
              },
            },
          ]}
        />
      )}
      {editing && (
        <PositionsSheet
          row={editing}
          positions={positions}
          selfId={member.id}
          canAdmin={canAdmin}
          onClose={() => setEditing(null)}
          onSaved={(self) => {
            setEditing(null);
            if (self) window.location.reload();
            else live.refresh();
          }}
        />
      )}
    </Section>
  );
}

function PositionsSheet({
  row,
  positions,
  selfId,
  canAdmin,
  onClose,
  onSaved,
}: {
  row: RoleMember;
  positions: Position[];
  selfId: string;
  canAdmin: boolean;
  onClose: () => void;
  onSaved: (self: boolean) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const held = new Set(row.positions ?? []);
  const self = row.id === selfId;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const changes = positions.filter((p) => (f.get(p.key) === 'on') !== held.has(p.key));
    if (changes.length === 0) return onClose();
    setBusy(true);
    setError('');
    try {
      // Grants first, so giving someone Admin before you step down never leaves the club without one.
      const ordered = [...changes].sort((a, b) => Number(held.has(a.key)) - Number(held.has(b.key)));
      for (const p of ordered) await setPosition(row.id, p.key, !held.has(p.key));
      toast.success('Positions saved');
      onSaved(self);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Positions for ${row.display_name}`}
      description={row.role === 'officer' ? 'Changes are recorded in audit history.' : 'Giving any position also gives officer access. Changes are recorded in audit history.'}
    >
      <form className="form-stack" onSubmit={submit}>
        <fieldset className="check-list">
          <legend className="sr-only">Positions</legend>
          {positions.map((p) => {
            const locked = p.key === 'admin' && ((held.has('admin') && !self) || !canAdmin);
            return (
              <label key={p.key} className="checkbox-label">
                <input type="checkbox" name={p.key} defaultChecked={held.has(p.key)} disabled={locked} />
                <span>
                  {p.title}
                  {p.key === 'admin' && (
                    <span className="small muted check-hint">
                      {!canAdmin ? 'Only an Admin can make someone Admin.' : locked ? 'Only they can step down from Admin.' : 'Everything, including positions, officer access, settings and audit history.'}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className="muted small">Taking away a position leaves officer access as it is; revoke that separately.</p>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Saving…' : 'Save positions'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
