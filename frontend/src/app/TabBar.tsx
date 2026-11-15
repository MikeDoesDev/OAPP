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
};

/** Bottom tab bar shown on phones (hidden on wider screens, where the sidebar navigation is used). */
export function TabBar({tabs}: {tabs: Tab[]}) {
  return (
    <nav className="tabbar" aria-label="App sections">
      {tabs.map(({to, label, name, Icon, active, badge}) => (
        <Link
          key={to}
          to={to}
          className={active ? 'tab active' : 'tab'}
          aria-label={badge ? `${name}, ${badge} new` : name}
          aria-current={active ? 'page' : undefined}
        >
          <span className="tab-icon">
            <Icon size={22} aria-hidden="true" />
            {badge ? <span className="tab-badge" aria-hidden="true">{badge > 9 ? '9+' : badge}</span> : null}
          </span>
          <span className="tab-label">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
