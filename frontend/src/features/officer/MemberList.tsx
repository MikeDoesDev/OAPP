import {useState} from 'react';
import {Users} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {exportRows, LiveStatus, PaceFlag, paces} from '@/features/officer/shared';
import type {MemberRow} from '@/features/officer/types';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** Every member with category totals, pace flags and unexcused absences; filterable and exportable. */
export function MemberList({semester}: {semester: string}) {
  const live = useLiveQuery<MemberRow[]>('/api/officer/members?semesterId=' + semester);
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all');
  const rows = (live.data ?? []).filter(
    (m) =>
      (m.display_name + ' ' + m.email).toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'Service' && m.service < 6) ||
        (filter === 'Brotherhood' && m.brotherhood < 3) ||
        (filter === 'Leadership' && m.leadership < 4) ||
        (filter === 'at-risk' && paces(m).includes('AT_RISK')) ||
        (filter === 'behind' && paces(m).some((s) => s === 'AT_RISK' || s === 'BEHIND')) ||
        (filter === 'unexcused' && (m.unexcused ?? 0) > 0)),
  );
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Member points</h2>
        <Button variant="outline" onClick={() => exportRows('member-points', rows)}>
          Export displayed totals
        </Button>
        <Users size={20} />
      </div>
      <div className="filter-row">
        <label>
          Search members
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" />
        </label>
        <label>
          Missing requirement
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All members</option>
            <option>Service</option>
            <option>Brotherhood</option>
            <option>Leadership</option>
            <option value="behind">Behind or at risk (pace)</option>
            <option value="at-risk">At risk (pace)</option>
            <option value="unexcused">Has unexcused absences</option>
          </select>
        </label>
      </div>
      <LiveStatus {...live} />
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Service</th>
              <th>Brotherhood</th>
              <th>Leadership</th>
              <th>Unexcused</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>
                  <strong>{m.display_name}</strong>
                  <div className="small muted">
                    {m.email}
                    {!m.active ? ' · Inactive' : ''}
                  </div>
                </td>
                <td>
                  {m.service} / 6<PaceFlag status={m.service_pace} />
                </td>
                <td>
                  {m.brotherhood} / 3<PaceFlag status={m.brotherhood_pace} />
                </td>
                <td>
                  {m.leadership} / 4<PaceFlag status={m.leadership_pace} />
                </td>
                <td>{m.unexcused ?? 0}</td>
                <td>
                  <Button variant="outline" asChild>
                    <Link to={'/officer/members/' + m.id}>View / adjust</Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {live.data && rows.length === 0 && <p className="muted">No members match these filters.</p>}
    </section>
  );
}
