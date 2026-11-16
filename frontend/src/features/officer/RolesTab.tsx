import {useState} from 'react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {useLiveQuery} from '@/lib/useLiveQuery';
import {changeRole, toolsPaths, type RoleMember} from './toolsApi';

export function RolesTab({semester}: {semester: string}) {
  const live = useLiveQuery<RoleMember[]>(toolsPaths.roles(semester));
  const {member, semesterClosed} = useSession();
  const confirm = useConfirm();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = Array.isArray(live.data) ? live.data : null;
  const officerCount = rows?.filter((r) => r.active && r.role === 'officer').length ?? 0;

  async function change(row: RoleMember, role: 'officer' | 'leadership', grant: boolean) {
    const label = role === 'officer' ? 'officer' : 'Leadership Officer';
    if (
      !(await confirm({
        title: `${grant ? 'Grant' : 'Revoke'} ${label} access for ${row.display_name}?`,
        body:
          role === 'officer'
            ? 'Officer access applies across semesters. Changes are recorded in audit history.'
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

  return (
    <Section title="Officer roles">
      <p className="muted">
        Officers manage the organization. Leadership Officers manage groups and challenges for this semester. Keep at least one active officer.
      </p>
      <Field label="Find a member">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      {(error || live.error) && <ErrorMessage message={error || live.error!} />}
      {!rows && !live.error && <SkeletonRows label="Loading roles" />}
      {rows && (
        <DataTable
          label="Officer roles"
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
            {header: 'Officer', cell: (r) => <Badge>{r.role === 'officer' ? 'Officer' : 'Member'}</Badge>},
            {header: 'Leadership', cell: (r) => <Badge>{r.leadership ? 'Leadership Officer' : 'Not appointed'}</Badge>},
            {
              header: 'Actions',
              actions: true,
              cell: (r) => (
                <>
                  <Button
                    variant="outline"
                    disabled={busy || (!r.active && r.role !== 'officer') || (r.active && r.role === 'officer' && officerCount <= 1)}
                    onClick={() => void change(r, 'officer', r.role !== 'officer')}
                  >
                    {r.role === 'officer' ? 'Revoke officer' : 'Grant officer'}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || semesterClosed || (!r.active && !r.leadership)}
                    onClick={() => void change(r, 'leadership', !r.leadership)}
                  >
                    {r.leadership ? 'Revoke leadership' : 'Grant leadership'}
                  </Button>
                </>
              ),
            },
          ]}
        />
      )}
    </Section>
  );
}
