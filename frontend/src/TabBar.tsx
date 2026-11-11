import type {LucideIcon} from 'lucide-react';

export type Tab<T extends string> = {
  id: T;
  /** Short visible label, e.g. "Group". */
  label: string;
  /** Full accessible name; must contain the visible label, e.g. "My Group". */
  name: string;
  Icon: LucideIcon;
};

/** Bottom tab bar shown on phones (hidden on wider screens, where the sidebar navigation is used). */
export function TabBar<T extends string>({tabs, active, onSelect}: {
  tabs: Tab<T>[];
  active: T | null;
  onSelect: (id: T) => void;
}) {
  return (
    <nav className="tabbar" aria-label="App sections">
      {tabs.map(({id, label, name, Icon}) => (
        <button
          key={id}
          type="button"
          className={id === active ? 'tab active' : 'tab'}
          aria-label={name}
          aria-current={id === active ? 'page' : undefined}
          onClick={() => onSelect(id)}
        >
          <span className="tab-icon"><Icon size={22} aria-hidden="true"/></span>
          <span className="tab-label">{label}</span>
        </button>
      ))}
    </nav>
  );
}
