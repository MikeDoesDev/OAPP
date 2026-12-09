import {useState} from 'react';
import {useConfirm, useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {PhotoCropper} from '@/features/me/PhotoCropper';

/** Choose, crop and upload a profile photo, or remove it. The old photo stays until the new one is saved. */
export function PhotoControls({hasPhoto, onChange}: {hasPhoto: boolean; onChange: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  async function upload(jpeg: Blob) {
    const form = new FormData();
    form.append('photo', jpeg, 'profile.jpg');
    await api.postForm('/api/me/profile/photo', form);
    setFile(null);
    toast.success('Photo saved');
    onChange();
  }

  async function remove() {
    if (!(await confirm({title: 'Remove your profile photo?', body: 'Members will see your initials instead.', confirmLabel: 'Remove photo', tone: 'danger'}))) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/me/profile/photo/delete', {});
      toast.success('Photo removed');
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-controls">
      <label className="button button-secondary file-button">
        {hasPhoto ? 'Change photo' : 'Add photo'}
        <input type="file" accept="image/jpeg,image/png" disabled={busy} className="sr-only" onChange={e => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (!chosen) return;
          if (!['image/jpeg', 'image/png'].includes(chosen.type)) {
            setError('Choose a JPEG or PNG photo.');
            return;
          }
          setError('');
          setFile(chosen);
        }}/>
      </label>
      {hasPhoto && <Button variant="quiet" disabled={busy} onClick={() => void remove()}>Remove photo</Button>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {file && <PhotoCropper file={file} onCancel={() => setFile(null)} onSave={upload}/>}
    </div>
  );
}
