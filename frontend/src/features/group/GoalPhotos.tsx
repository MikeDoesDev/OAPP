import {useState} from 'react';
import {Camera} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/**
 * Optional photos on a goal. Only the group can see them (only the owner, on an Only me goal); only the owner can add
 * or delete. `canAdd` is off for goals from before weekly goals.
 */
export function GoalPhotos({goal, owner, onlyMe = false, canAdd = owner}: {goal: string; owner: boolean; onlyMe?: boolean; canAdd?: boolean}) {
  const audience = onlyMe ? 'you' : 'your group';
  const live = useLiveQuery<Array<{id: string}>>('/api/leadership/goals/' + goal + '/photos', CALM);
  const confirm = useConfirm();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const photos = Array.isArray(live.data) ? live.data : [];

  async function upload(file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append('photo', file);
    setBusy(true);
    setError('');
    try {
      await api.postForm('/api/leadership/goals/' + goal + '/photos', form);
      toast.success('Photo added');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const yes = await confirm({title: 'Delete this photo?', body: onlyMe ? 'It is deleted for good.' : 'It is removed for everyone in your group.', confirmLabel: 'Delete photo', tone: 'danger'});
    if (!yes) return;
    try {
      await api.post('/api/leadership/photos/' + id + '/delete', {});
      toast.success('Photo deleted');
      live.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!owner && photos.length === 0 && !live.error) return null;
  return (
    <div className="goal-photos">
      {(error || live.error) && <ErrorMessage message={error || live.error} />}
      {photos.length > 0 && (
        <ul className="photo-grid" aria-label={`Goal photos, visible only to ${audience}`}>
          {photos.map((p) => (
            <li key={p.id}>
              <img src={'/api/leadership/photos/' + p.id} alt="Group goal progress photo" loading="lazy" />
              {owner && (
                <Button variant="quiet" onClick={() => void remove(p.id)}>
                  Delete photo
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <label className="button button-quiet file-button">
          <Camera size={17} aria-hidden="true" />
          {busy ? 'Uploading…' : 'Add a photo'}
          <input type="file" accept="image/jpeg,image/png" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {canAdd && <p className="muted small">JPEG or PNG up to 20 MB. Only {audience} can see it.</p>}
    </div>
  );
}
