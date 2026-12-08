import {useState} from 'react';
import {Receipt} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {EmptyState, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ReimbursementCard} from '@/features/finance/ReimbursementCard';
import {ReimbursementSheet} from '@/features/finance/ReimbursementSheet';
import {financePaths, withdrawReimbursement, type Reimbursement} from '@/features/finance/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/** More → Reimbursements (F4): ask to be paid back, then follow each request as its own card. */
export function ReimbursementsPage() {
  const toast = useToast();
  const {data, error, refresh} = useLiveQuery<Reimbursement[]>(financePaths.mine, CALM);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const rows = Array.isArray(data) ? data.filter((r) => r.status !== 'WITHDRAWN') : null;

  async function withdraw(r: Reimbursement) {
    setBusy(r.id);
    try {
      await withdrawReimbursement(r.id);
      toast.success('Request withdrawn.');
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <PageHeader
        title="Reimbursements"
        back={{to: '/more', label: 'More'}}
        description="Paid for something for the organization? Ask to be paid back by Venmo or Zelle."
        actions={<Button onClick={() => setOpen(true)}>Request a reimbursement</Button>}
      />
      {error && <ErrorMessage message={error} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading your reimbursements" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Receipt} title="No requests yet">
          Your requests show here, each with where it stands.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <div className="money-list cards">
          {rows.map((r) => (
            <ReimbursementCard key={r.id} r={r} level={2}>
              {r.status === 'PENDING' && (
                <div className="button-row">
                  <Button variant="ghost" disabled={busy === r.id} onClick={() => void withdraw(r)}>
                    Withdraw<span className="sr-only"> {r.purpose}</span>
                  </Button>
                </div>
              )}
            </ReimbursementCard>
          ))}
        </div>
      )}
      {open && (
        <ReimbursementSheet
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            refresh();
          }}
        />
      )}
    </>
  );
}
