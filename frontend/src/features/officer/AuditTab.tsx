import {useState} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {DataTable, EmptyState, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {formatTime} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {toolsPaths, type AuditPage, type RoleMember} from './toolsApi';

export function AuditTab({semester}: {semester: string}) {
  const [filters, setFilters] = useState({memberId: '', officerId: '', action: '', from: '', to: ''});
  const [page, setPage] = useState(0);
  const params = new URLSearchParams({semesterId: semester, page: String(page), size: '25'});
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const live = useLiveQuery<AuditPage>(`/api/officer/audit?${params}`, CALM);
  const members = useLiveQuery<RoleMember[]>(toolsPaths.roles(semester), CALM);
  const people = Array.isArray(members.data) ? members.data : [];
  const data = live.data?.rows ? live.data : null;
  function filter(key: keyof typeof filters, value: string) {
    setFilters({...filters, [key]: value});
    setPage(0);
  }
  return (
    <Section title="Audit history">
      <p className="muted">Corrections, decisions, removals and appointments. Includes organization-wide changes. Dates use Central time.</p>
      <div className="form-grid">
        {(['memberId', 'officerId'] as const).map((key) => (
          <Field key={key} label={key === 'memberId' ? 'Member' : 'Acting officer'}>
            <select value={filters[key]} onChange={(e) => filter(key, e.target.value)}>
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <Field label="Action type">
          <select value={filters.action} onChange={(e) => filter('action', e.target.value)}>
            <option value="">All types</option>
            {data?.actions.map((action) => (
              <option key={action} value={action}>
                {action.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <Field label="From">
          <input type="date" value={filters.from} onChange={(e) => filter('from', e.target.value)} />
        </Field>
        <Field label="Through">
          <input type="date" value={filters.to} min={filters.from} onChange={(e) => filter('to', e.target.value)} />
        </Field>
      </div>
      {(live.error || members.error) && <ErrorMessage message={live.error || members.error!} />}
      {!data && !live.error && <SkeletonRows label="Loading audit history" />}
      {data && (
        <>
          <DataTable
            label="Audit history"
            rows={data.rows}
            rowKey={(r) => r.source + r.id}
            empty={<EmptyState title="No matching history" />}
            columns={[
              {
                header: 'Action',
                primary: true,
                cell: (r) => (
                  <>
                    <strong>{r.action.replaceAll('_', ' ')}</strong>
                    <p>{r.detail}</p>
                  </>
                ),
              },
              {header: 'Member', cell: (r) => r.member_name ?? 'Organization / event'},
              {header: 'Acting officer', cell: (r) => r.officer_name},
              {header: 'When', cell: (r) => formatTime(r.created_at)},
            ]}
          />
          <div className="row-with-action" aria-label="Audit pagination">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Previous page
            </Button>
            <span role="status">
              Page {page + 1} · {data.total} records
            </span>
            <Button variant="secondary" disabled={(page + 1) * data.size >= data.total} onClick={() => setPage(page + 1)}>
              Next page
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}
