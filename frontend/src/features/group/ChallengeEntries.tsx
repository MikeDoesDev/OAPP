import {useState} from 'react';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {amountText, PHOTO_TYPES, photoForm, type Challenge, type LogEntry} from '@/features/group/challengeModel';
import {api} from '@/lib/api';
import {calendarDay} from '@/lib/format';

/**
 * What your group logged, newest first, or who in it is done, by name and never by who was first (D14). Only your group
 * sees this. Your own amounts can be removed and given a photo while the challenge is open.
 */
export function ChallengeEntries({challenge: c, logs, memberId, onChange}: {
  challenge: Challenge; logs: {data: LogEntry[] | null; error: string}; memberId?: string; onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const everyone = c.format === 'completion';
  const loaded = Array.isArray(logs.data) ? logs.data : [];
  const entries = everyone ? [...loaded].sort((a, b) => a.display_name.localeCompare(b.display_name)) : loaded;
  const count = entries.filter((l) => !l.voided_at).length;

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePhoto(photo: string) {
    if (await confirm({title: 'Delete this photo?', body: 'Your entry stays and still counts.', confirmLabel: 'Delete photo', tone: 'danger'})) {
      await run(() => api.post('/api/leadership/challenge-photos/' + photo + '/delete', {}), 'Photo deleted.');
    }
  }

  async function removeEntry(entry: string) {
    if (await confirm({title: 'Remove this entry?', body: 'It stops counting, and it still shows as removed in your group history.', confirmLabel: 'Remove', tone: 'danger'})) {
      await run(() => api.post('/api/leadership/challenge-logs/' + entry + '/remove', {reason: null}), 'Entry removed.');
    }
  }

  return (
    <details>
      <summary>{everyone ? `Who's done in your group (${count})` : `Your group's entries (${count})`}</summary>
      {(error || logs.error) && <p className="notice error" role="alert">{error || logs.error}</p>}
      {logs.data && entries.length === 0 && <p className="muted">{everyone ? 'No one yet.' : 'No entries yet.'}</p>}
      <ul className="entry-log">
        {entries.map((l) => {
          const mine = l.member_id === memberId;
          const editable = mine && !l.voided_at && !everyone && c.status === 'active';
          return (
            <li key={l.id} className={l.voided_at ? 'removed' : undefined}>
              <strong>{l.display_name}</strong>
              {!everyone && <> · {calendarDay(l.entry_date)} · {amountText(c, l.amount)}</>}
              {l.note && <div>{l.note}</div>}
              {l.voided_at && <div className="small muted">Removed by {l.voided_by_name}: {l.void_reason}</div>}
              {l.photo_id && (
                <div className="entry-photo">
                  <img src={'/api/leadership/challenge-photos/' + l.photo_id} loading="lazy" alt={`${l.display_name}'s photo for ${calendarDay(l.entry_date)}`} />
                  {mine && <Button variant="quiet" disabled={busy} onClick={() => void deletePhoto(l.photo_id!)}>Delete photo</Button>}
                </div>
              )}
              {editable && !l.photo_id && (
                <label className="small">
                  Add a photo
                  <input type="file" accept={PHOTO_TYPES} disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void run(() => api.postForm('/api/leadership/challenge-logs/' + l.id + '/photo', photoForm(file)), 'Photo added.');
                      e.target.value = '';
                    }} />
                </label>
              )}
              {editable && <Button variant="quiet" disabled={busy} onClick={() => void removeEntry(l.id)}>Remove</Button>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
