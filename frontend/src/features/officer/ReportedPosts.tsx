import {useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, EmptyState, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {relativeTime} from '@/lib/format';

/** GET /api/officer/post-reports: only group posts with open reports (T38, decision D25). */
export type ReportedPost = {
  id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  member_id: string;
  author: string;
  group_name: string;
  semester_name: string;
  reports: Array<{reason: string | null; reporter: string; created_at: string}>;
};

export const postReportPaths = {
  list: '/api/officer/post-reports',
  remove: (id: string) => `/api/officer/post-reports/${id}/remove`,
  dismiss: (id: string) => `/api/officer/post-reports/${id}/dismiss`,
};

/**
 * Officer Portal → Requests → Reported posts (posts switch). Remove hides the post for its group ("Removed by an
 * officer"); Dismiss closes the reports and keeps it. Nothing else from any group shows here.
 */
export function ReportedPosts({rows, error, refresh}: {rows: ReportedPost[] | null; error: string; refresh: () => void}) {
  const {member} = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);

  async function act(post: ReportedPost, what: 'remove' | 'dismiss') {
    if (what === 'remove') {
      const yes = await confirm({
        title: 'Remove this post?',
        body: `${post.author}'s group will see "Removed by an officer" in its place.`,
        confirmLabel: 'Remove',
        tone: 'danger',
      });
      if (!yes) return;
    }
    setBusy(true);
    try {
      await api.post(postReportPaths[what](post.id), {});
      toast.success(what === 'remove' ? 'Post removed' : 'Reports dismissed');
      refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="reported-posts">
      <div className="section-heading">
        <h2 id="reported-posts">Reported posts</h2>
        {!!rows?.length && <Badge tone="warning">{rows.length} to review</Badge>}
      </div>
      <p className="muted small">Group posts that members reported. Officers see nothing else from any group.</p>
      {error && <ErrorMessage message={error} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading reported posts" />}
      {rows?.length === 0 && <EmptyState icon={ShieldCheck} title="Nothing reported">Posts members report show up here.</EmptyState>}
      <ul className="entry-log queue">
        {rows?.map((post) => (
          <li key={post.id}>
            <div className="request-head">
              <strong>{post.author}</strong>
              <span className="muted small">{post.group_name} · {post.semester_name}</span>
            </div>
            <blockquote className="queue-reason">{post.body}</blockquote>
            <p className="muted small">Posted {relativeTime(post.created_at)}{post.edited_at ? ' · edited' : ''}</p>
            <ul className="reported-reasons small" aria-label={post.reports.length === 1 ? '1 report' : `${post.reports.length} reports`}>
              {post.reports.map((r) => (
                <li key={r.reporter + r.created_at}>
                  <strong>{r.reporter}</strong>: {r.reason ?? <span className="muted">No reason given</span>}
                </li>
              ))}
            </ul>
            {post.member_id === member.id ? (
              <p className="muted small">Another officer reviews reports on your own post.</p>
            ) : (
              <div className="button-row decision-row">
                <Button variant="destructive" disabled={busy} onClick={() => void act(post, 'remove')}>
                  Remove<span className="sr-only"> {post.author}'s post</span>
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => void act(post, 'dismiss')}>
                  Dismiss<span className="sr-only"> reports on {post.author}'s post</span>
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
