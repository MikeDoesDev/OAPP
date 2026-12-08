import {useState} from 'react';
import {AlertCircle, ChevronRight, QrCode, TrendingDown, type LucideIcon} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Badge, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import type {EventsResponse} from '@/features/events/api';
import type {Standing} from '@/features/progress/Pace';
import {withQuery} from '@/lib/api';
import {formatTime, shortDate} from '@/lib/format';
import {Link} from '@/lib/router';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/** One record behind a category total (GET /api/me/points/{category}). */
export type LedgerRow = {
  kind: 'CHECKED_IN' | 'ADDED_BY_OFFICER' | 'REMOVED' | 'ADJUSTMENT';
  title: string | null;
  eventId: string | null;
  points: number;
  late: boolean;
  at: string;
  reason: string | null;
};
export type Ledger = {
  category: string;
  total: number;
  rows: LedgerRow[];
  pending: Array<{id: string; kind: 'EVENT' | 'OTHER'; points: number | null; title: string | null; description: string; submitted_at: string}>;
};

/** Why a row counted, or didn't, in plain words. */
function why(r: LedgerRow): string {
  if (r.kind === 'REMOVED') return `Not counted: an officer removed this credit${r.reason ? ` (${r.reason})` : ''}`;
  if (r.kind === 'ADJUSTMENT') return `Officer adjustment${r.reason ? `: ${r.reason}` : ''}`;
  if (r.kind === 'ADDED_BY_OFFICER') return `Counted: added by an officer${r.reason ? ` (${r.reason})` : ''}`;
  return `Counted: checked in ${formatTime(r.at)}${r.late ? ' · late' : ''}`;
}

/**
 * "Where these came from": every check-in, removal and adjustment behind one category's total, newest first, adding up
 * to the number on the card. Requests still waiting are listed apart, because they don't count yet.
 */
export function LedgerSheet({semester, category, onClose}: {semester: string; category: string; onClose: () => void}) {
  const live = useLiveQuery<Ledger>(withQuery(`/api/me/points/${encodeURIComponent(category)}`, {semesterId: semester}), CALM);
  const data = live.data;
  return (
    <Sheet open onClose={onClose} title={`${category} points`} description={data ? `${data.total} ${data.total === 1 ? 'point' : 'points'} counted this semester` : undefined}>
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={3} label="Loading your points" />}
      {data && (
        <>
          {data.rows.length === 0 ? (
            <p className="muted">Nothing yet. Check in at a {category} event and it shows up here.</p>
          ) : (
            <ul className="ledger-list" aria-label={`Where your ${category} points came from`}>
              {data.rows.map((r, i) => (
                <li key={i} className={r.kind === 'REMOVED' ? 'removed' : undefined}>
                  <span className="ledger-text">
                    <strong>{r.title ?? 'Points adjustment'}</strong>
                    <span className="muted small">{why(r)}</span>
                  </span>
                  <span className="ledger-points" aria-label={`${r.points > 0 ? 'plus ' : r.points < 0 ? 'minus ' : ''}${Math.abs(r.points)} ${Math.abs(r.points) === 1 ? 'point' : 'points'}`}>
                    {r.points > 0 ? '+' : r.points < 0 ? '−' : ''}{Math.abs(r.points)}
                  </span>
                </li>
              ))}
              <li className="ledger-total">
                <strong>Total</strong>
                <span className="ledger-points">{data.total}</span>
              </li>
            </ul>
          )}
          {data.pending.length > 0 && (
            <section className="ledger-pending" aria-labelledby="ledger-pending">
              <h3 id="ledger-pending">Waiting for an officer</h3>
              <ul className="ledger-list">
                {data.pending.map((p) => (
                  <li key={p.id}>
                    <span className="ledger-text">
                      <strong>{p.title ?? p.description}</strong>
                      <span className="muted small">Pending: request sent {shortDate(p.submitted_at)}. It counts once approved.</span>
                    </span>
                    <Badge tone="warning">{p.points ? `+${p.points} pending` : 'Pending'}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="muted small">
            Something missing or wrong? <Link to="/attendance">Ask about it in My attendance</Link>.
          </p>
        </>
      )}
    </Sheet>
  );
}

/**
 * Makes a whole category card the button that opens its breakdown (mobile-ux-plan item 2). The button covers the
 * card, so a tap anywhere on it works; a chevron shows it opens.
 */
export function LedgerButton({semester, category, earned, required}: {semester: string; category: string; earned: number; required: number}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="card-open" onClick={() => setOpen(true)}>
        <span className="sr-only">{category}: {earned} of {required} points. See where they came from</span>
        <ChevronRight className="card-open-chevron" size={20} aria-hidden="true" />
      </button>
      {open && <LedgerSheet semester={semester} category={category} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The one thing most worth doing next, at the top of Progress (docs/product-plan.md B5): check in where it's open,
 * ask to be excused from a missed mandatory event, or catch up in a category that's behind. Nothing when all is well.
 */
export function NeedsAttention({events, categories}: {events: EventsResponse['events'] | null; categories: Record<string, Standing>}) {
  const open = events?.find((e) => e.status === 'OPEN' && e.kind !== 'CALENDAR');
  const missed = events?.find((e) => e.status === 'MISSED' && e.can_request_absence);
  const behind = Object.entries(categories).find(([, s]) => s.pace?.status === 'AT_RISK') ?? Object.entries(categories).find(([, s]) => s.pace?.status === 'BEHIND');
  type Tone = 'info' | 'danger' | 'warning';
  let item: {icon: LucideIcon; tone: Tone; tag: string; text: string; detail: string; to: string; action: string} | null = null;
  if (open)
    item = {icon: QrCode, tone: 'info', tag: 'Open now', text: `Check-in is open for ${open.title}`, detail: 'Scan the code at the event to get your points.', to: '/events/' + open.id, action: 'Open event'};
  else if (missed)
    item = {icon: AlertCircle, tone: 'danger', tag: 'Mandatory', text: `You missed ${missed.title}`, detail: 'It was a mandatory event. You can still ask to be excused.', to: '/events/' + missed.id, action: 'See event'};
  else if (behind) {
    const [name, s] = behind;
    const short = Math.max(0, Math.ceil((s.pace?.expectedByToday ?? 0) - s.earned));
    const risk = s.pace?.status === 'AT_RISK';
    item = {
      icon: TrendingDown,
      tone: risk ? 'danger' : 'warning',
      tag: risk ? 'At risk' : 'Behind',
      text: short > 0 ? `You're ${short} ${name} ${short === 1 ? 'point' : 'points'} behind pace.` : `${name} is behind pace.`,
      detail: `A ${name} event or two this month catches you up.`,
      to: '/events',
      action: 'Find events',
    };
  }
  if (!item) return null;
  const Icon = item.icon;
  return (
    <section className="panel home-attention" aria-labelledby="needs-attention">
      <h2 id="needs-attention" className="sr-only">
        Needs your attention
      </h2>
      <div className="card-row">
        <span className={'row-icon ' + item.tone} aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="row-body">
          <div className="row-top">
            <p className="row-title">{item.text}</p>
            <Badge tone={item.tone}>{item.tag}</Badge>
          </div>
          <p className="row-note">{item.detail}</p>
        </div>
      </div>
      <Button asChild>
        <Link to={item.to}>
          {item.action}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
