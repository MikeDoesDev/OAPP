import {createContext, useCallback, useContext, useEffect, useMemo, type ReactNode} from 'react';
import {api} from '@/lib/api';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/**
 * Unread group posts (docs/mobile-ux-plan.md item 4): a dot on the Group tab when someone in your group posted since
 * you last opened Activity. "Last opened" is kept on the server (V37), so the dot clears on every device.
 */
type Unread = {count: number; markSeen: () => void};
const UnreadContext = createContext<Unread>({count: 0, markSeen: () => {}});

const unreadPath = (semester: string) => `/api/group/${semester}/posts/unread`;
const seenPath = (semester: string) => `/api/group/${semester}/posts/seen`;

/** One poll for the whole app (tab bar, sidebar and the Group page's Activity tab read it). */
export function GroupUnreadProvider({semester, enabled, children}: {semester: string | null; enabled: boolean; children: ReactNode}) {
  const live = useLiveQuery<{unread: number}>(enabled && semester ? unreadPath(semester) : null, CALM);
  const raw = live.data?.unread;
  const count = typeof raw === 'number' && raw > 0 ? raw : 0;
  const {refresh} = live;
  const markSeen = useCallback(() => {
    if (!semester) return;
    api.post(seenPath(semester), {}).then(refresh, () => {
      /* not in a group, or offline: the dot just stays until next time */
    });
  }, [semester, refresh]);
  const value = useMemo(() => ({count, markSeen}), [count, markSeen]);
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

export function useGroupUnread(): Unread {
  return useContext(UnreadContext);
}

/** Marks posts seen whenever Activity shows a newer one than before (on open, and as new posts arrive). */
export function useMarkPostsSeen(newest: string | undefined) {
  const {markSeen} = useGroupUnread();
  useEffect(() => {
    if (newest) markSeen();
  }, [newest, markSeen]);
}

export const unreadLabel = (count: number) => `${count} new ${count === 1 ? 'post' : 'posts'}`;
