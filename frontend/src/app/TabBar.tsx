import {useEffect, type MouseEvent} from 'react';
import type {LucideIcon} from 'lucide-react';
import {openTab, rememberIn, watchScroll} from '@/app/tabMemory';
import {Link, usePath} from '@/lib/router';

export type Tab = {
  to: string;
  /** Short visible label, e.g. "Group". */
  label: string;
  /** Full accessible name; must contain the visible label, e.g. "My Group". */
  name: string;
  Icon: LucideIcon;
  active: boolean;
  /** Optional count shown on the icon (e.g. unread items). */
  badge?: number;
  /** Optional quiet dot for new group posts: the count is in the accessible name, not on screen. */
  dot?: number;
};

/**
 * Bottom tab bar shown on phones (hidden on wider screens, where the sidebar navigation is used). Each tab remembers
 * where you were in it (tabMemory.ts); a tab is known by its label.
 */
export function TabBar({tabs}: {tabs: Tab[]}) {
  const path = usePath();
  const current = tabs.find((tab) => tab.active)?.label;
  useEffect(watchScroll, []);
  useEffect(() => {
    if (current) rememberIn(current);
  }, [current, path]);
  const open = (event: MouseEvent<HTMLAnchorElement>, label: string, to: string, active: boolean) => {
    // A new tab or window (modifier keys, middle click) opens the tab's own address as usual.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openTab(label, to, active);
  };
  return (
    <nav className="tabbar" aria-label="App sections">
      {tabs.map(({to, label, name, Icon, active, badge, dot}) => (
        <Link
          key={to}
          to={to}
          onClick={(event) => open(event, label, to, active)}
          className={active ? 'tab active' : 'tab'}
          // With a count, the name comes from the visible label plus hidden words, so it always contains what's shown.
          aria-label={badge ? undefined : dot ? `${name}, ${dot} new ${dot === 1 ? 'post' : 'posts'}` : name}
          aria-current={active ? 'page' : undefined}
        >
          <span className="tab-icon">
            <Icon size={22} aria-hidden="true" />
            {badge ? <span className="tab-badge" aria-hidden="true">{badge > 9 ? '9+' : badge}</span> : null}
            {!badge && dot ? <span className="tab-dot" aria-hidden="true" /> : null}
          </span>
          <span className="tab-label">
            {label}
            {badge ? <span className="sr-only">, {badge} waiting</span> : null}
          </span>
        </Link>
      ))}
    </nav>
  );
}
