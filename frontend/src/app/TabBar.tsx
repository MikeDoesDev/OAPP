import type {LucideIcon} from 'lucide-react';
import {Link} from '@/lib/router';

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

/** Bottom tab bar shown on phones (hidden on wider screens, where the sidebar navigation is used). */
export function TabBar({tabs}: {tabs: Tab[]}) {
  return (
    <nav className="tabbar" aria-label="App sections">
      {tabs.map(({to, label, name, Icon, active, badge, dot}) => (
        <Link
          key={to}
          to={to}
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
