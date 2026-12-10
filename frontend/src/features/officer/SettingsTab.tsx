import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {DataTable, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {saveSetting, type Setting, type Storage} from '@/features/officer/api';
import {formatTime, relativeTime} from '@/lib/format';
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
        {s.status && (
          <p className="small danger-text">
            Last try {relativeTime(s.status.at)} failed: {s.status.message}
          </p>
        )}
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
        {(s.kind === 'NUMBER' || s.kind === 'TEXT') && (
          <form
            className={s.kind === 'TEXT' ? 'number-setting text-setting' : 'number-setting'}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void save(draft.trim());
            }}
          >
            {s.kind === 'NUMBER' ? (
              <input id={id} type="number" aria-describedby={id + '-help'} min={s.min} max={s.max} step={1} value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)} required />
            ) : (
              <input id={id} type="text" aria-describedby={id + '-help'} maxLength={40} autoComplete="off" spellCheck={false} value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)} />
            )}
            <Button variant="secondary" disabled={busy || draft.trim() === s.value}>
              Save
            </Button>
          </form>
        )}
      </div>
    </li>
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
