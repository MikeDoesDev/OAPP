import {useState} from 'react';
import {Bell} from 'lucide-react';
import {Dialog} from '@/components/Dialog';
import {EmptyState, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {useToast} from '@/components/feedback';
import {Link} from '@/lib/router';
import {formatTime} from '@/lib/format';
import {ACTIVE, useLiveQuery} from '@/lib/useLiveQuery';
import {markNotificationsRead, notificationLabels, notificationPaths, type NotificationFeed} from './api';
import './notifications.css';

/** Mount once in the shell. The bell and open center share one polling query. */
export function NotificationBell({semester}: {semester: string}) {
  const [open, setOpen] = useState(false);
  const live = useLiveQuery<NotificationFeed>(notificationPaths.feed(semester), ACTIVE);
  const count = live.data?.unreadCount ?? 0;
  return (
    <>
      <Button
        variant="quiet"
        className="notification-bell"
        onClick={() => setOpen(true)}
        aria-label={`Notifications${count ? `, ${count} unread` : ''}`}
      >
        <Bell size={20} aria-hidden="true" className="desktop-only" />
        <img src="/oa-mark.png" alt="" width={36} height={36} className="phone-only notification-logo" />
        {count > 0 && (
          <span className="notification-count" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Notifications" variant="sheet">
        <NotificationList semester={semester} live={live} onNavigate={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** Standalone route content; alternatively use NotificationBell for a sheet. */
export function NotificationCenter({semester}: {semester: string}) {
  const live = useLiveQuery<NotificationFeed>(notificationPaths.feed(semester), ACTIVE);
  return (
    <section aria-label="Notifications">
      <h2>Notifications</h2>
      <NotificationList semester={semester} live={live} />
    </section>
  );
}

function NotificationList({
  semester,
  live,
  onNavigate,
}: {
  semester: string;
  live: {
    data: NotificationFeed | null;
    error: string;
    refresh: () => void;
    optimistic: (update: (feed: NotificationFeed) => NotificationFeed, save: () => Promise<unknown>) => Promise<void>;
  };
  onNavigate?: () => void;
}) {
  const [error, setError] = useState('');
  const toast = useToast();
  const items = Array.isArray(live.data?.items) ? live.data.items : [];
  // Shown as read at once (with the bell's count); a refusal puts them back and says why.
  async function mark(keys: string[]) {
    setError('');
    const read = (feed: NotificationFeed): NotificationFeed => ({
      items: feed.items.map((n) => (keys.includes(n.key) ? {...n, read: true} : n)),
      unreadCount: Math.max(0, feed.unreadCount - feed.items.filter((n) => !n.read && keys.includes(n.key)).length),
    });
    try {
      await live.optimistic(read, () => markNotificationsRead(semester, keys));
      toast.success('Marked as read');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="notification-panel">
      {(live.error || error) && (
        <div role="alert">
          <p>{error || live.error}</p>
          <Button variant="secondary" onClick={live.refresh}>
            Retry
          </Button>
        </div>
      )}
      {!live.data && !live.error && <SkeletonRows label="Loading notifications" />}
      {live.data && (
        <>
          <p className="muted small">Recent updates and mandatory events in the next 7 days. Preferences are in Me.</p>
          {items.length === 0 ? (
            <EmptyState title="You're all caught up">No notifications match your preferences.</EmptyState>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={!items.some((n) => !n.read)}
                onClick={() => void mark(items.filter((n) => !n.read).map((n) => n.key))}
              >
                Mark all as read
              </Button>
              <ul className="notification-list">
                {items.map((item) => (
                  <li key={item.key} className="notification-row">
                    <div>
                      <span className="muted small">
                        {notificationLabels[item.type]} · {item.read ? 'Read' : 'Unread'}
                      </span>
                      <Link to={item.href} onClick={onNavigate}>
                        {item.title}
                      </Link>
                      <time className="muted small" dateTime={item.occurredAt}>
                        {formatTime(item.occurredAt)}
                      </time>
                    </div>
                    {!item.read && (
                      <Button variant="quiet" aria-label={`Mark ${item.title} as read`} onClick={() => void mark([item.key])}>
                        Mark as read
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
