import {useState} from 'react';
import {Download} from 'lucide-react';
import {DataTable, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/kit';
import {gdPaths, officerPaths, type MemberRow} from '@/features/officer/api';
import {exportRows, LiveStatus, PaceFlag, paces} from '@/features/officer/shared';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Filter = 'all' | 'Service' | 'Brotherhood' | 'Leadership' | 'behind' | 'at-risk' | 'unexcused' | 'gd';

/** Semester requirements. Points stay points: Service 6, Brotherhood 3, Leadership 4. */
const REQUIRED = {Service: 6, Brotherhood: 3, Leadership: 4};

function matches(m: MemberRow, filter: Filter, gdDone: boolean): boolean {
  switch (filter) {
    case 'gd':
      return !gdDone;
    case 'all':
      return true;
    case 'Service':
      return m.service < REQUIRED.Service;
    case 'Brotherhood':
      return m.brotherhood < REQUIRED.Brotherhood;
    case 'Leadership':
      return m.leadership < REQUIRED.Leadership;
    case 'at-risk':
      return paces(m).includes('AT_RISK');
    case 'behind':
      return paces(m).some((s) => s === 'AT_RISK' || s === 'BEHIND');
    case 'unexcused':
      return (m.unexcused ?? 0) > 0;
  }
}

/** Every member with category totals, pace flags and unexcused absences; filterable and exportable. */
export function MemberList({semester}: {semester: string}) {
  const live = useLiveQuery<MemberRow[]>(officerPaths.members(semester), CALM);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const gd = useLiveQuery<Record<string, boolean>>(gdPaths.complete(semester), CALM);
  const gdDone = (m: MemberRow) => !!gd.data?.[m.id];
  const all = Array.isArray(live.data) ? live.data : [];
  const rows = all.filter((m) => (m.display_name + ' ' + m.email).toLowerCase().includes(search.trim().toLowerCase()) && matches(m, filter, gdDone(m)));

  return (
    <section className="panel" aria-labelledby="member-points">
      <div className="section-heading">
        <h2 id="member-points">Member points</h2>
        <Button variant="outline" disabled={rows.length === 0} onClick={() => exportRows('member-points', rows)}>
          <Download size={16} aria-hidden="true" />
          Export displayed totals
        </Button>
      </div>
      <div className="filter-row">
        <label>
          Search members
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" />
        </label>
        <label>
          Missing requirement
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            <option value="all">All members</option>
            <option>Service</option>
            <option>Brotherhood</option>
            <option>Leadership</option>
            <option value="behind">Behind or at risk (pace)</option>
            <option value="at-risk">At risk (pace)</option>
            <option value="unexcused">Has unexcused absences</option>
            <option value="gd">Gladiator Dash not complete</option>
          </select>
        </label>
      </div>
      <LiveStatus {...live} />
      {!live.data && !live.error && <SkeletonRows count={5} label="Loading members" />}
      {live.data && (
        <>
          <p className="muted small result-count" aria-live="polite">
            {rows.length === all.length ? `${all.length} members` : `${rows.length} of ${all.length} members`}
          </p>
          <DataTable
            label="Member points"
            rows={rows}
            rowKey={(m) => m.id}
            empty={<p className="muted">No members match these filters.</p>}
            columns={[
              {
                header: 'Member',
                primary: true,
                cell: (m) => (
                  <>
                    <strong>{m.display_name}</strong>
                    <div className="small muted">
                      {m.email}
                      {!m.active ? ' · Inactive' : ''}
                    </div>
                  </>
                ),
              },
              {header: 'Service', cell: (m) => <Total value={m.service} required={REQUIRED.Service} pace={m.service_pace} />},
              {header: 'Brotherhood', cell: (m) => <Total value={m.brotherhood} required={REQUIRED.Brotherhood} pace={m.brotherhood_pace} />},
              {header: 'Leadership', cell: (m) => <Total value={m.leadership} required={REQUIRED.Leadership} pace={m.leadership_pace} />},
              {header: 'Gladiator Dash', cell: (m) => (gd.data ? <Badge tone={gdDone(m) ? 'success' : 'neutral'}>{gdDone(m) ? 'Complete' : 'In progress'}</Badge> : '–')},
              {header: 'Unexcused', numeric: true, cell: (m) => m.unexcused ?? 0},
              {
                header: 'Actions',
                actions: true,
                cell: (m) => (
                  <Button variant="outline" asChild>
                    <Link to={'/officer/members/' + m.id}>View / adjust</Link>
                  </Button>
                ),
              },
            ]}
          />
        </>
      )}
    </section>
  );
}

function Total({value, required, pace}: {value: number; required: number; pace: MemberRow['service_pace']}) {
  return (
    <span className="total-cell">
      <span className={value >= required ? 'total met' : 'total'}>
        {value} / {required}
      </span>
      <PaceFlag status={pace} />
    </span>
  );
}
