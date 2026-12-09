import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, Field, PageHeader, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ChangeHistory} from '@/features/events/ChangeHistory';
import {officerPaths, type MemberDetail} from '@/features/officer/api';
import {GdSheet} from '@/features/officer/GdSheet';
import {progressPaths, type Progress} from '@/features/progress/api';
import {GladiatorDashCard} from '@/features/progress/Standing';
import {LiveStatus, useCorrections} from '@/features/officer/shared';
import {formatTime} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/** One member for officers: totals, an audited point adjustment, attendance and correction history. */
export function MemberPoints({id, semester}: {id: string; semester: string}) {
  const live = useLiveQuery<MemberDetail>(officerPaths.member(id, semester), CALM);
  const confirm = useConfirm();
  const toast = useToast();
  const correct = useCorrections();
  const {perms} = useSession();
  const [category, setCategory] = useState('Service');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const standing = useLiveQuery<Progress>(progressPaths.ofMember(id, semester), CALM);
  const [editingGd, setEditingGd] = useState(false);
  const back = {to: '/officer/members', label: 'Member points'};
  const data = live.data;

  if (!data)
    return (
      <>
        <PageHeader title="Member" back={back} />
        <LiveStatus {...live} />
        {!live.error && <SkeletonRows count={3} label="Loading member" />}
      </>
    );

  const name = data.member.display_name;
  const before = data.progress.categories[category]?.earned ?? 0;
  const amount = Number(delta);
  const after = before + amount;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const yes = await confirm({
      title: `Change ${name}'s ${category} points?`,
      body: `${category} goes from ${before} to ${after}. The change and your reason are saved in the audit history.`,
      confirmLabel: 'Confirm point adjustment',
      tone: amount < 0 ? 'danger' : 'default',
    });
    if (!yes) return;
    setBusy(true);
    setError('');
    try {
      await correct('/api/officer/adjustments', {memberId: id, semesterId: semester, category, delta: amount, reason});
      setDelta('');
      setReason('');
      toast.success('Point adjustment saved.');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={name} back={back} description={data.member.email + (data.member.active ? '' : ' · Inactive')} />
      <LiveStatus {...live} />

      <section className="recap" aria-label="Category totals">
        {Object.entries(data.progress.categories).map(([label, p]) => (
          <div key={label}>
            <p className="stat-number">
              {p.earned}
              <span className="stat-of"> / {p.required}</span>
            </p>
            <p className="muted small">{label}</p>
          </div>
        ))}
      </section>

      {standing.data?.gd && (
        <GladiatorDashCard
          gd={standing.data.gd}
          own={false}
          action={
            perms.can('gd') ? (
              <Button variant="secondary" onClick={() => setEditingGd(true)}>
                Update
              </Button>
            ) : undefined
          }
        />
      )}
      {editingGd && standing.data?.gd && (
        <GdSheet
          memberId={id}
          memberName={name}
          semester={semester}
          gd={standing.data.gd}
          onClose={() => setEditingGd(false)}
          onSaved={() => {
            setEditingGd(false);
            standing.refresh();
          }}
        />
      )}

      {perms.can('points_correct') && (
      <Section title="Adjust category points">
        <p className="muted small">For a specific missed or incorrect event, use that event's attendance page instead.</p>
        <form className="form-grid adjust-form" onSubmit={submit}>
          <Field label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option>Service</option>
              <option>Brotherhood</option>
              <option>Leadership</option>
            </select>
          </Field>
          <Field label="Point change" error={delta && after < 0 ? 'Points cannot go below zero.' : undefined}>
            <input type="number" min={-1000} max={1000} step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. 2 or -1" required />
          </Field>
          <p className="change-preview wide">
            Before: <strong>{before}</strong> → After: <strong>{after}</strong> {category} points
          </p>
          <Field label="Reason" className="wide" hint="Shown to the member and kept in the audit history.">
            <textarea required maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error && (
            <div className="wide">
              <ErrorMessage message={error} />
            </div>
          )}
          <div className="wide">
            <Button disabled={busy || !delta || amount === 0 || after < 0}>{busy ? 'Saving correction…' : 'Confirm point adjustment'}</Button>
          </div>
        </form>
      </Section>
      )}

      <Section title="Attendance history">
        <DataTable
          label="Attendance history"
          rows={data.attendance}
          rowKey={(a) => a.id}
          empty={<p className="muted">No attendance recorded this semester.</p>}
          columns={[
            {header: 'Event', primary: true, cell: (a) => a.title},
            {header: 'Category', cell: (a) => a.category},
            {header: 'Recorded', cell: (a) => formatTime(a.recorded_at)},
            {header: 'Entry', cell: (a) => (a.source === 'officer' ? 'Officer-added' : 'Member check-in')},
            {header: 'Points', numeric: true, cell: (a) => (a.revoked ? 0 : a.awarded_points)},
            {header: 'Status', cell: (a) => <Badge tone={a.revoked ? 'warning' : 'success'}>{a.revoked ? 'Revoked' : 'Valid'}</Badge>},
          ]}
        />
      </Section>

      <Section title="Correction history">
        <ChangeHistory changes={data.changes} />
      </Section>
    </>
  );
}
