import {cloneElement, isValidElement, useId, type HTMLAttributes, type ReactElement, type ReactNode} from 'react';
import {ArrowLeft, ChevronDown, ChevronRight, type LucideIcon} from 'lucide-react';
import {Link} from '@/lib/router';

/* Small building blocks shared by every screen. Layout and color come from styles.css tokens. */

/* ---------- Page header ---------- */

/** Title block at the top of a screen: optional back link, the one h1, a line of context, and the primary action. */
export function PageHeader({title, description, back, actions}: {
  title: string;
  description?: ReactNode;
  /** Where "back" goes, e.g. {to: '/officer/events', label: 'Events'}. */
  back?: {to: string; label: string};
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      {back && (
        <Link className="back-link" to={back.to}>
          <ArrowLeft size={16} aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="page-header-row">
        <div className="page-header-text">
          <h1>{title}</h1>
          {description && <p className="muted">{description}</p>}
        </div>
        {actions && <div className="page-header-actions">{actions}</div>}
      </div>
    </header>
  );
}

/* ---------- Badge ---------- */

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

/** Status pill. Color always comes with words, never alone. */
export function Badge({tone = 'neutral', children, icon: Icon}: {tone?: Tone; children: ReactNode; icon?: LucideIcon}) {
  return (
    <span className={'status badge-' + tone}>
      {Icon && <Icon size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}

/* ---------- Empty, loading, error ---------- */

/** What a screen shows when there is nothing yet: why it's empty and what to do next. */
export function EmptyState({icon: Icon, title, children, action}: {icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode}) {
  return (
    <div className="empty-state">
      {Icon && <Icon size={28} aria-hidden="true" />}
      <h2 className="empty-title">{title}</h2>
      {children && <p className="muted small">{children}</p>}
      {action}
    </div>
  );
}

/** Grey placeholder block shaped like the content that is loading. */
export function Skeleton({width, height = 16, radius}: {width?: number | string; height?: number | string; radius?: number | string}) {
  return <span className="skeleton" style={{width, height, borderRadius: radius}} aria-hidden="true" />;
}

/** Placeholder for a list of rows (events, members, requests). Announces "Loading" to screen readers once. */
export function SkeletonRows({count = 3, label = 'Loading'}: {count?: number; label?: string}) {
  return (
    <div className="skeleton-rows" role="status" aria-label={label}>
      {Array.from({length: count}, (_, i) => (
        <div key={i} className="skeleton-row">
          <Skeleton width={44} height={44} radius={10} />
          <div>
            <Skeleton width={`${62 - i * 9}%`} height={15} />
            <Skeleton width={`${38 + i * 6}%`} height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder for a whole screen while its code downloads: a page title, a line under it, and rows. */
export function ScreenSkeleton({label}: {label: string}) {
  return (
    <>
      <div className="page-header skeleton-header">
        <Skeleton width="min(340px, 70%)" height={36} />
        <Skeleton width="min(520px, 90%)" height={16} />
      </div>
      <SkeletonRows count={3} label={label} />
    </>
  );
}

/* ---------- Form field ---------- */

type FieldProps = {
  label: string;
  /** Help text shown under the control. */
  hint?: ReactNode;
  /** Validation message shown next to the control and announced. */
  error?: string;
  /** Marks the label "(optional)"; required fields are the default and stay unmarked. */
  optional?: boolean;
  className?: string;
  /** Exactly one input, select or textarea. */
  children: ReactElement<Record<string, unknown>>;
};

/** Label + control + hint + inline error, wired together for screen readers. */
export function Field({label, hint, error, optional, className, children}: FieldProps) {
  const id = useId();
  const hintId = hint ? id + '-hint' : undefined;
  const errorId = error ? id + '-error' : undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id: (children.props.id as string | undefined) ?? id,
        'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
        'aria-invalid': error ? true : undefined,
      })
    : children;
  const controlId = (isValidElement(children) && (children.props.id as string | undefined)) || id;
  return (
    <div className={'field' + (error ? ' field-invalid' : '') + (className ? ' ' + className : '')}>
      <label htmlFor={controlId}>
        {label}
        {optional && <span className="field-optional"> (optional)</span>}
      </label>
      {control}
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------- Tabs ---------- */

export type TabLink = {to: string; label: string; active: boolean; count?: number};

/**
 * Section tabs where each tab is a real address (e.g. the Officer Portal sections).
 * variant "sub" is the lighter second row for the screens inside one section.
 */
export function TabLinks({tabs, label, variant = 'main'}: {tabs: TabLink[]; label: string; variant?: 'main' | 'sub'}) {
  return (
    <nav className={variant === 'sub' ? 'portal-tabs sub-tabs' : 'portal-tabs'} aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} className={'portal-tab' + (tab.active ? ' active' : '')} aria-current={tab.active ? 'page' : undefined}>
          {tab.label}
          {tab.count ? <span className="count">{tab.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/** A small either/or switch (2–4 options), e.g. list or calendar. */
export function Segmented<T extends string>({label, value, options, onChange}: {
  label: string;
  value: T;
  options: Array<{value: T; label: string; Icon?: LucideIcon}>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label} style={{gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`}}>
      {options.map(({value: v, label: text, Icon}) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'segment active' : 'segment'} onClick={() => onChange(v)}>
          {Icon && <Icon size={16} aria-hidden="true" />}
          {text}
        </button>
      ))}
    </div>
  );
}

/* ---------- Data table that becomes cards on phones ---------- */

export type Column<Row> = {
  header: string;
  cell: (row: Row) => ReactNode;
  /** The row's title on phones: shown first and larger, without its column label. */
  primary?: boolean;
  /** Buttons and links: shown last on phones, without a label. */
  actions?: boolean;
  /** Right-align numbers on desktop. */
  numeric?: boolean;
};

/**
 * A table on desktop (sticky header, compact actions) and a list of labeled cards on phones,
 * so officer screens never scroll sideways. Explicit roles keep it a table for screen readers in both layouts.
 */
export function DataTable<Row>({columns, rows, rowKey, label, empty}: {
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Accessible name, e.g. "Member points". */
  label: string;
  empty?: ReactNode;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="data-table-wrap">
      <table className="data-table" role="table" aria-label={label}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((c) => (
              <th key={c.header} role="columnheader" scope="col" className={c.numeric ? 'numeric' : undefined}>
                {c.actions ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr key={rowKey(row)} role="row">
              {columns.map((c) => (
                <td
                  key={c.header}
                  role="cell"
                  data-label={c.primary || c.actions ? undefined : c.header}
                  className={(c.primary ? 'cell-primary' : c.actions ? 'cell-actions' : '') + (c.numeric ? ' numeric' : '') || undefined}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Card, section header, row ---------- */

/**
 * A card: a white surface with a hairline border, 16 px inside and 16 px from the next card (24 inside on wider
 * screens). Never put a card inside a card; use rows or a divider.
 */
export function Card({as: Tag = 'section', className, children, ...rest}: {as?: 'section' | 'div' | 'nav' | 'article' | 'aside'; className?: string; children: ReactNode} & HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={'panel' + (className ? ' ' + className : '')} {...rest}>
      {children}
    </Tag>
  );
}

/** A card's heading: its h2 (or a named chip when it has an icon) with an optional action on the right. */
export function SectionHeader({title, id, icon, action}: {title: ReactNode; id?: string; icon?: LucideIcon; action?: ReactNode}) {
  return (
    <div className={icon ? 'card-head' : 'section-heading'}>
      {icon ? (
        <CardChip id={id} icon={icon}>
          {title}
        </CardChip>
      ) : (
        <h2 id={id}>{title}</h2>
      )}
      {action}
    </div>
  );
}

/** A titled card. Use instead of nesting panels inside panels. */
export function Section({title, action, children, id, className, icon}: {title?: string; action?: ReactNode; children: ReactNode; id?: string; className?: string; icon?: LucideIcon}) {
  const auto = useId();
  const headingId = id ?? auto;
  return (
    <Card className={className} aria-labelledby={title ? headingId : undefined}>
      {title && <SectionHeader title={title} id={headingId} icon={icon} action={action} />}
      {children}
    </Card>
  );
}

export type RowTone = 'success' | 'warning' | 'danger' | 'info' | 'solid' | 'quiet';

/**
 * One line of a card: an optional round icon (or another `leading` element), a title with an optional detail line
 * under it, and an optional trailing value, badge or button. Rows sit in a `<ul className="card-rows">` (each renders
 * its own `<li>`) and are split by hairlines. With `to` the whole row is a link, and with `onClick` a button; both end
 * in a chevron. Put rows that pair a label with a value in `<ul className="card-rows pairs">`.
 */
export function Row({icon: Icon, tone, leading, title, detail, trailing, to, onClick, disabled, children, className}: {
  icon?: LucideIcon;
  tone?: RowTone;
  /** Something other than an icon to start the row, e.g. an event's date tile. */
  leading?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  to?: string;
  onClick?: () => void;
  /** A button row that has nothing to open (shown without its chevron). */
  disabled?: boolean;
  /** More content under the detail line (buttons, a list). */
  children?: ReactNode;
  className?: string;
}) {
  const content = (
    <>
      {Icon && (
        <span className={'row-icon' + (tone ? ' ' + tone : '')} aria-hidden="true">
          <Icon size={18} />
        </span>
      )}
      {leading}
      <span className="row-body">
        <span className="row-title">{title}</span>
        {detail && <span className="row-note">{detail}</span>}
        {children}
      </span>
      {trailing && <span className="row-trailing">{trailing}</span>}
      {(to || (onClick && !disabled)) && <ChevronRight className="row-chevron" size={18} aria-hidden="true" />}
    </>
  );
  const classes = 'card-row' + (className ? ' ' + className : '');
  return (
    <li>
      {to ? (
        <Link className={classes} to={to}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" className={classes} onClick={onClick} disabled={disabled}>
          {content}
        </button>
      ) : (
        <div className={classes}>{content}</div>
      )}
    </li>
  );
}

/**
 * A card's name as a small bubble: icon and word in a rounded pill (docs/design-system.md, Home cards). It is the
 * card's h2, so the icon is hidden and the words are the heading.
 */
export function CardChip({id, icon: Icon, children}: {id?: string; icon: LucideIcon; children: ReactNode}) {
  return (
    <h2 id={id} className="card-chip">
      <Icon size={15} aria-hidden="true" />
      {children}
    </h2>
  );
}

/**
 * A section that shows one line until it's opened (mobile-ux-plan item 10: one main thing per screen, the rest on
 * request). The summary says the useful part, so most people never need to open it.
 */
export function Fold({title, summary, children, className, defaultOpen = false, icon: Icon}: {title: string; summary: ReactNode; children: ReactNode; className?: string; defaultOpen?: boolean; icon?: LucideIcon}) {
  const headingId = useId();
  return (
    <section className={'panel fold' + (className ? ' ' + className : '')} aria-labelledby={headingId}>
      <details open={defaultOpen}>
        <summary>
          {Icon && (
            <span className="row-icon" aria-hidden="true">
              <Icon size={18} />
            </span>
          )}
          <span className="fold-text">
            <h2 id={headingId}>{title}</h2>
            <span className="muted small">{summary}</span>
          </span>
          <ChevronDown className="fold-chevron" size={20} aria-hidden="true" />
        </summary>
        <div className="fold-body">{children}</div>
      </details>
    </section>
  );
}
