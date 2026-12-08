import {ChevronRight, Receipt} from 'lucide-react';
import {CardChip} from '@/components/kit';
import {ReimbursementCard} from '@/features/finance/ReimbursementCard';
import {financePaths, type Reimbursement} from '@/features/finance/api';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

const RECENT_MS = 14 * 86_400_000;

/** Whether the home page should show this request: still open, or paid or denied in the last two weeks. */
export function showOnHome(r: Reimbursement, now = Date.now()): boolean {
  if (r.status === 'PENDING' || r.status === 'APPROVED') return true;
  if (r.status !== 'PAID' && r.status !== 'DENIED') return false;
  const at = r.paid_at ?? r.decided_at;
  return !!at && now - new Date(at).getTime() < RECENT_MS;
}

/** Home page card (F4): appears once a member has sent a request, and goes away two weeks after it's finished. */
export function HomeReimbursements() {
  const {data} = useLiveQuery<Reimbursement[]>(financePaths.mine, CALM);
  const shown = (Array.isArray(data) ? data : []).filter((r) => showOnHome(r)).slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <section className="panel home-money" aria-labelledby="home-reimbursements">
      <div className="card-head">
        <CardChip id="home-reimbursements" icon={Receipt}>
          Reimbursements
        </CardChip>
        <Link to="/more/reimbursements" className="text-link">
          See all<span className="sr-only"> reimbursements</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="money-list rows">
        {shown.map((r) => (
          <ReimbursementCard key={r.id} r={r} />
        ))}
      </div>
    </section>
  );
}
