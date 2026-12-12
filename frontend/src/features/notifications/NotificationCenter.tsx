import {useId, useState} from 'react';
import {Bell, BellRing} from 'lucide-react';
import {Dialog} from '@/components/Dialog';
import {EmptyState, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {useToast} from '@/components/feedback';
import {ACTIVE, useLiveQuery} from '@/lib/useLiveQuery';
import {markNotificationsRead, notificationPaths, type NotificationFeed} from './api';
import {NotificationCard} from './NotificationCard';
import {dayGroupLabels, groupByDay} from './when';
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
        <NotificationList semester={semester} live={live} groupHeading="h3" onNavigate={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** "Your updates" (/notifications): the same list under the page's own heading; the sheet comes from NotificationBell. */
export function NotificationCenter({semester}: {semester: string}) {
  const live = useLiveQuery<NotificationFeed>(notificationPaths.feed(semester), ACTIVE);
  return (
    <section aria-label="Notifications">
      <NotificationList semester={semester} live={live} groupHeading="h2" />
    </section>
  );
}

function NotificationList({
  semester,
  live,
  groupHeading: Heading,
  onNavigate,
}: {
  semester: string;
  /** The Today / Yesterday / Earlier headings sit one level under the screen's or sheet's title. */
  groupHeading: 'h2' | 'h3';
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
  const headingId = useId();
  const items = Array.isArray(live.data?.items) ? live.data.items : [];
  const unread = items.filter((n) => !n.read);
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
          <div className="notification-toolbar">
            <p className="muted small">Recent updates and mandatory events in the next 7 days. Preferences are in Me.</p>
            {items.length > 0 && (
              <Button variant="quiet" disabled={!unread.length} onClick={() => void mark(unread.map((n) => n.key))}>
                Mark all as read
              </Button>
            )}
          </div>
          {items.length === 0 ? (
            <EmptyState icon={BellRing} title="You're all caught up">
              Request decisions, posts, polls and upcoming events will show up here.
            </EmptyState>
          ) : (
            groupByDay(items).map(({group, items}) => (
              <section key={group} className="notification-group" aria-labelledby={headingId + group}>
                <Heading id={headingId + group} className="notification-group-title">
                  {dayGroupLabels[group]}
                </Heading>
                <ul className="notification-list">
                  {items.map((item) => (
                    <NotificationCard key={item.key} item={item} onRead={() => void mark([item.key])} onNavigate={onNavigate} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
