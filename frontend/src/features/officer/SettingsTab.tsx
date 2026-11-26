import {useState, type FormEvent} from 'react';
import {Plus} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, DataTable, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {addGdActivity, gdPaths, saveSetting, setGdActivityActive, type GdActivityRow, type Setting, type Storage} from '@/features/officer/api';
import {formatTime} from '@/lib/format';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {PositionPermissions} from '@/features/officer/PositionPermissions';
import {CalendarSyncSettings} from '@/features/officer/CalendarSyncSettings';

/**
 * Officer Settings: organization policy as data. Each setting saves on its own the moment it changes,
 * and every change is written to the audit log with who made it. The list comes from the server
 * (Settings.java), so a new setting appears here without any change to this screen.
 */
export function SettingsTab({semester}: {semester: string}) {
  const live = useLiveQuery<Setting[]>('/api/officer/settings', ONCE);
  const settings = Array.isArray(live.data) ? live.data : null;
  const groups = settings ? [...new Set(settings.map((s) => s.group))] : [];

  return (
    <>
      <PositionPermissions />
      <CalendarSyncSettings />
      {live.error && <ErrorMessage message={live.error} />}
      {!settings && !live.error && <SkeletonRows count={4} label="Loading settings" />}
      {groups.map((group) => (
        <Section key={group} title={group}>
          <ul className="setting-list">
            {settings!
              .filter((s) => s.group === group)
              .map((s) => (
                <SettingRow key={s.key} setting={s} onSaved={live.refresh} />
              ))}
          </ul>
        </Section>
      ))}
      {settings && <GdActivities semester={semester} />}
      {settings && <StorageMeter />}
    </>
  );
}

function SettingRow({setting: s, onSaved}: {setting: Setting; onSaved: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(s.value);
  const id = 'setting-' + s.key.replace(/\W/g, '-');

  async function save(value: string) {
    if (value === s.value) return;
    setBusy(true);
    setError('');
    try {
      await saveSetting(s.key, value);
      toast.success('Saved');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setDraft(s.value);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="setting">
      <div className="setting-text">
        <label htmlFor={id}>{s.label}</label>
        <p className="muted small" id={id + '-help'}>
          {s.help}
        </p>
        <p className="muted small setting-meta">
          {s.value === s.defaultValue ? 'Default' : 'Changed from the default'}
          {s.updatedByName && s.updatedAt ? ` · last changed by ${s.updatedByName}, ${formatTime(s.updatedAt)}` : ''}
        </p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="setting-control">
        {s.kind === 'CHOICE' && (
          <select id={id} aria-describedby={id + '-help'} value={s.value} disabled={busy} onChange={(e) => void save(e.target.value)}>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {s.kind === 'TOGGLE' && (
          <label className="switch">
            <input id={id} type="checkbox" role="switch" aria-describedby={id + '-help'} checked={s.value === 'true'} disabled={busy} onChange={(e) => void save(String(e.target.checked))} />
            <span aria-hidden="true">{s.value === 'true' ? 'On' : 'Off'}</span>
          </label>
        )}
        {s.kind === 'NUMBER' && (
          <form
            className="number-setting"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void save(draft);
            }}
          >
            <input id={id} type="number" aria-describedby={id + '-help'} min={s.min} max={s.max} step={1} value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)} required />
            <Button variant="outline" disabled={busy || draft === s.value}>
              Save
            </Button>
          </form>
        )}
      </div>
    </li>
  );
}

/** The semester's list of Gladiator Dash qualifying activities. Retiring one keeps completions already recorded. */
export function GdActivities({semester}: {semester: string}) {
  const {semesterName} = useSession();
  const live = useLiveQuery<GdActivityRow[]>(gdPaths.activities(semester), ONCE);
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = Array.isArray(live.data) ? live.data : [];

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
      live.refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={`Gladiator Dash activities · ${semesterName ?? 'this semester'}`}>
      <p className="muted small">
        The qualifying activities members can complete this semester. Officers record who did each one from Member points → a member.
      </p>
      <form
        className="inline-add"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => addGdActivity(semester, name), 'Activity added')) setName('');
        }}
      >
        <Field label="New activity" error={error}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required placeholder="e.g. Blood drive" />
        </Field>
        <Button disabled={busy}>
          <Plus size={17} aria-hidden="true" />
          Add activity
        </Button>
      </form>
      {live.error && <ErrorMessage message={live.error} />}
      <DataTable
        label="Gladiator Dash activities"
        rows={rows}
        rowKey={(a) => a.id}
        empty={live.data ? <p className="muted">No activities yet for this semester. Add the first one above.</p> : null}
        columns={[
          {header: 'Activity', primary: true, cell: (a) => a.name},
          {header: 'Members completed', numeric: true, cell: (a) => a.completions},
          {header: 'Status', cell: (a) => <Badge tone={a.active ? 'success' : 'neutral'}>{a.active ? 'Active' : 'Retired'}</Badge>},
          {
            header: 'Actions',
            actions: true,
            cell: (a) => (
              <Button variant="outline" disabled={busy} onClick={() => void run(() => setGdActivityActive(a.id, !a.active), a.active ? 'Retired' : 'Restored')}>
                {a.active ? 'Retire' : 'Restore'}
              </Button>
            ),
          },
        ]}
      />
    </Section>
  );
}

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB';

/** Database size against the plan limit, with photos broken out, so officers see growth early. */
export function StorageMeter({compact = false}: {compact?: boolean}) {
  const live = useLiveQuery<Storage>('/api/officer/storage', ONCE);
  const s = live.data && typeof live.data.databaseBytes === 'number' && live.data.photos ? live.data : null;
  const tone = !s ? 'ok' : s.percentUsed >= 90 ? 'danger' : s.percentUsed >= 70 ? 'warning' : 'ok';
  return (
    <Section title="Storage">
      {live.error && <ErrorMessage message={live.error} />}
      {live.data && !s && <ErrorMessage message="Storage information is unavailable. Refresh to try again." />}
      {!live.data && !live.error && <SkeletonRows count={1} label="Loading storage" />}
      {s && (
        <>
          <p className="storage-line">
            <strong>{megabytes(s.databaseBytes)}</strong> of {megabytes(s.limitBytes)} used ({s.percentUsed}%)
          </p>
          <div className={'meter meter-' + tone} role="meter" aria-label="Database storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, s.percentUsed)} aria-valuetext={`${s.percentUsed}% of the database limit used`}>
            <span style={{width: `${Math.min(100, Math.max(1, s.percentUsed))}%`}} />
          </div>
          <p className="muted small">
            {tone === 'danger' && 'Almost full. Most hosts stop accepting new data at the limit: turn on photo retention above or move to a larger database plan. '}
            {tone === 'warning' && 'Getting full. Photos are usually the largest part. '}
            Photos use {megabytes(s.photoBytes)}. {s.retentionDays > 0 ? `Proof and challenge photos are deleted ${s.retentionDays} days after their semester ends.` : 'Photos are kept until an officer sets a retention period above.'}
          </p>
          {!compact && (
            <DataTable
              label="Photo storage"
              rows={Object.entries(s.photos)}
              rowKey={([label]) => label}
              columns={[
                {header: 'Photos', primary: true, cell: ([label]) => label},
                {header: 'Count', numeric: true, cell: ([, v]) => v.count},
                {header: 'Size', numeric: true, cell: ([, v]) => megabytes(v.bytes)},
              ]}
            />
          )}
        </>
      )}
    </Section>
  );
}
