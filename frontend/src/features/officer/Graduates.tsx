import {useState} from 'react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Graduate = {id: string; display_name: string; grad_month: number; grad_year: number; role: string; has_position: boolean};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Confirm graduates as alumni in one step, at the May handover (docs/decisions.md D6a). They keep their history, leave
 * the active roster, and can still sign in to the directory, the map and their own profile. Officers hand over their
 * positions first.
 */
export function GraduatesSection() {
  const {perms} = useSession();
  const live = useLiveQuery<Graduate[]>('/api/officer/graduates', CALM);
  const toast = useToast();
  const confirm = useConfirm();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const rows = Array.isArray(live.data) ? live.data : [];
  const eligible = rows.filter((g) => g.role !== 'officer' && !g.has_position);

  async function graduate() {
    const ids = [...picked];
    const yes = await confirm({
      title: `Make ${ids.length} ${ids.length === 1 ? 'member' : 'members'} alumni?`,
      body: "They leave the active roster and lose any responsibilities. Their history stays, and they can still sign in to People and their own profile. You can bring someone back later.",
      confirmLabel: 'Make alumni',
    });
    if (!yes) return;
    setBusy(true);
    try {
      const r = await api.post<{graduated: number}>('/api/officer/graduates', {memberIds: ids});
      toast.success(`${r.graduated} ${r.graduated === 1 ? 'member is' : 'members are'} now alumni`);
      setPicked(new Set());
      live.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Graduates">
      <p className="muted small">Members whose graduation month has passed. Confirm them as alumni at the May handover.</p>
      {live.error && <ErrorMessage message={live.error} />}
      {!live.data && !live.error && <SkeletonRows count={2} label="Loading graduates" />}
      {live.data && rows.length === 0 && <p className="muted">No one's graduation date has passed.</p>}
      {rows.length > 0 && (
        <>
          <ul className="graduate-list">
            {rows.map((g) => {
              const officer = g.role === 'officer' || g.has_position;
              return (
                <li key={g.id}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      disabled={officer || !perms.can('roster')}
                      checked={picked.has(g.id)}
                      onChange={(e) => {
                        const next = new Set(picked);
                        if (e.target.checked) next.add(g.id);
                        else next.delete(g.id);
                        setPicked(next);
                      }}
                    />
                    {g.display_name} <span className="muted small">· {MONTHS[g.grad_month - 1]} {g.grad_year}</span>
                    {officer && <span className="muted small"> · hand over their positions first</span>}
                  </label>
                </li>
              );
            })}
          </ul>
          {perms.can('roster') && eligible.length > 0 && (
            <div className="button-row">
              <Button variant="secondary" onClick={() => setPicked(new Set(eligible.map((g) => g.id)))}>
                Select all {eligible.length}
              </Button>
              <Button disabled={busy || picked.size === 0} onClick={() => void graduate()}>
                Make {picked.size || ''} alumni
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
