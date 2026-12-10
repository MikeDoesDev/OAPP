import {useState, type FormEvent} from 'react';
import {MoreHorizontal} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';

/** The server's limit on a report's reason (PostReports.REASON_LIMIT). */
export const REPORT_REASON_LIMIT = 280;

/**
 * The quiet "…" on someone else's post, with Report inside (T38). Only officers with the posts switch see the report;
 * nobody in the group learns who reported, or that anyone did.
 */
export function PostMoreActions({postId, author}: {postId: string; author: string}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/group/posts/${postId}/report`, {reason});
      toast.success('Reported. Officers will take a look.');
      setOpen(false);
      setReason('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="reaction post-more" aria-label={`More actions for ${author}'s post`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="reaction-pill" aria-hidden="true"><MoreHorizontal size={16} /></span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Report this post" description="Officers who review posts will see it and your reason. Nobody in your group sees who reported it.">
        <form className="form-stack" onSubmit={submit}>
          <Field label="What's wrong?" optional hint={`Up to ${REPORT_REASON_LIMIT} characters.`}>
            <textarea rows={3} maxLength={REPORT_REASON_LIMIT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="button-row">
            <Button disabled={busy}>Report</Button>
            <Button type="button" variant="quiet" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
