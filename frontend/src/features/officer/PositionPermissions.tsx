import {useState} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Section, SkeletonRows} from '@/components/kit';
import {api} from '@/lib/api';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import type {Permission} from '@/app/session';

type Row = {key: string; title: string; permissions: Permission[]; locked: boolean};

/** What each switch lets a position do, in plain words. Order matches the server's list. */
export const PERMISSION_LABELS: Array<[Permission, string, string]> = [
  ['events_all', 'Run events in every category', 'Create and edit events, assign points, check-in links and QR, attendance at the event'],
  ['events_brotherhood', 'Run Brotherhood events', 'The same, for Brotherhood events only'],
  ['events_service', 'Run Service events', 'The same, for Service events only'],
  ['events_leadership', 'Run Leadership events', 'The same, for Leadership events only'],
  ['requests_all', 'Decide all requests', 'Every point request and excused absence'],
  ['requests_brotherhood', 'Decide Brotherhood point requests', ''],
  ['requests_service', 'Decide Service point requests', ''],
  ['requests_leadership', 'Decide Leadership point requests', ''],
  ['points_correct', 'Correct points', 'Point adjustments and removing or restoring credit'],
  ['gd', 'Record Gladiator Dash', 'Calls, Sponsorship Blitz and activities'],
  ['posts', 'Bulletin, polls and documents', ''],
  ['challenges', 'Groups and challenges (Leadership Officer)', 'Make groups, publish weekly and other challenges, review entries, in every semester'],
  ['roster', 'Roster and Leadership Officers', 'Add, invite, approve and deactivate members; appoint Leadership Officers'],
  ['semesters', 'Set up semesters', 'Dates and new semesters (closing one stays with Admins)'],
  ['positions', 'Assign positions', 'Every position except Admin'],
  ['finance', 'Reimbursements', "Approve, deny and mark reimbursements paid; sees members' Venmo and Zelle"],
];

/**
 * Admin screen: one card per position with its switches. Each switch saves the moment it changes and is written to
 * the audit history. Every officer can view; only an Admin reaches this screen to change it.
 */
export function PositionPermissions() {
  const live = useLiveQuery<Row[]>('/api/officer/positions/permissions', ONCE);
  const toast = useToast();
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  // Switches flip at once; a failed save puts them back.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const rows = Array.isArray(live.data) ? live.data : null;

  async function toggle(position: Row, permission: Permission, on: boolean) {
    const id = position.key + ':' + permission;
    setSaving(id);
    setError('');
    setLocal((l) => ({...l, [id]: on}));
    try {
      await api.post(`/api/officer/positions/${position.key}/permissions`, {permission, on});
      toast.success(`${position.title}: ${on ? 'on' : 'off'}`);
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
      setLocal((l) => ({...l, [id]: !on}));
    } finally {
      setSaving('');
    }
  }

  return (
    <Section title="What each position can do">
      <p className="muted small">
        Every officer can see the whole Officer Portal; these switches decide what they can change. Officers with no position can do everything except
        assign positions, run groups and challenges, and review reimbursements. Changes save right away and are recorded in the audit history.
      </p>
      {(error || live.error) && <ErrorMessage message={error || live.error!} />}
      {!rows && !live.error && <SkeletonRows count={3} label="Loading positions" />}
      {rows && (
        <div className="position-cards">
          {rows.map((p) => (
            <details key={p.key} className="position-card">
              <summary>
                <strong>{p.title}</strong>
                <span className="muted small">
                  {p.locked ? 'Everything, always' : summary(p, local)}
                </span>
              </summary>
              {p.locked ? (
                <p className="muted small">Admin can do everything, including settings, closing semesters, officer access and the audit history.</p>
              ) : (
                <fieldset className="check-list">
                  <legend className="sr-only">{p.title} can</legend>
                  {PERMISSION_LABELS.map(([perm, label, hint]) => (
                    <label key={perm} className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={local[p.key + ':' + perm] ?? p.permissions.includes(perm)}
                        disabled={saving !== ''}
                        onChange={(e) => void toggle(p, perm, e.target.checked)}
                      />
                      <span>
                        {label}
                        {hint && <span className="small muted check-hint">{hint}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
            </details>
          ))}
        </div>
      )}
    </Section>
  );
}

function summary(p: Row, local: Record<string, boolean>): string {
  const on = PERMISSION_LABELS.filter(([perm]) => local[p.key + ':' + perm] ?? p.permissions.includes(perm)).length;
  return on === 0 ? 'View only' : `${on} of ${PERMISSION_LABELS.length}`;
}
