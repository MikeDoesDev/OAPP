import type {ReactNode} from 'react';
import {Check, Receipt} from 'lucide-react';
import {Badge} from '@/components/kit';
import {STATUS, formatCents, payoutLabel, receiptUrl, type Reimbursement} from '@/features/finance/api';
import {calendarDay, dateOnly, relativeTime} from '@/lib/format';
import './finance.css';

/**
 * One request (F5): a receipt bubble, what it was for with the status tag top-right, one quiet line with the amount,
 * date and payout, and a three-step tracker (Sent → Approved → Paid). `level` keeps headings in order: 2 on its own
 * page, 3 inside a section. The list around it decides whether it's a row (inside a panel) or its own bubble.
 */
export function ReimbursementCard({r, level = 3, children}: {r: Reimbursement; level?: 2 | 3; children?: ReactNode}) {
  const s = STATUS[r.status];
  const Heading = level === 2 ? 'h2' : 'h3';
  const titleId = `reimbursement-${r.id}`;
  const note = caption(r);
  return (
    <article className={'money-card money-' + r.status.toLowerCase()} aria-labelledby={titleId}>
      <span className="money-icon" aria-hidden="true">
        <Receipt size={18} />
      </span>
      <div className="money-body">
        <div className="money-top">
          <Heading id={titleId}>{r.purpose}</Heading>
          <Badge tone={s.tone}>{s.label}</Badge>
        </div>
        <p className="money-meta">
          <strong className="money-amount">{formatCents(r.amount_cents)}</strong>
          {r.member_name ? <span>{r.member_name}</span> : null}
          <span className="money-date">{calendarDay(dateOnly(r.spent_on))}</span>
          <span>{payoutLabel(r.payout_method, r.payout_handle)}</span>
        </p>
        {(r.status === 'PENDING' || r.status === 'APPROVED' || r.status === 'PAID') && <Steps status={r.status} />}
        {note && <p className={r.status === 'DENIED' ? 'money-note money-denied-note' : 'money-note'}>{note}</p>}
        {r.has_receipt && (
          <a className="money-receipt" href={receiptUrl(r.id)} target="_blank" rel="noreferrer">
            View receipt<span className="sr-only"> for {r.purpose}</span>
          </a>
        )}
        {r.payout_handle === null && <p className="money-note">Payout details and any receipt were removed for privacy.</p>}
        {children}
      </div>
    </article>
  );
}

const STEPS = ['Sent', 'Approved', 'Paid'] as const;

/** Where the request stands, as three steps. Done and current steps are named for screen readers, not just coloured. */
function Steps({status}: {status: 'PENDING' | 'APPROVED' | 'PAID'}) {
  const done = status === 'PENDING' ? 1 : status === 'APPROVED' ? 2 : 3;
  return (
    <ol className="money-steps" aria-label="Progress">
      {STEPS.map((label, i) => {
        const state = i < done ? 'done' : i === done ? 'current' : 'todo';
        return (
          <li key={label} className={'money-step ' + state}>
            <span className="money-dot" aria-hidden="true">{state === 'done' && <Check size={10} strokeWidth={3} />}</span>
            {label}
            <span className="sr-only">{state === 'done' ? ', done' : state === 'current' ? ', next' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

function caption(r: Reimbursement): string {
  switch (r.status) {
    case 'PENDING':
      return `Sent ${relativeTime(r.submitted_at)} · waiting for the Treasurer`;
    case 'APPROVED':
      return `Approved by ${r.decided_by_name ?? 'the Treasurer'} · payment on its way`;
    case 'PAID':
      return `Paid ${r.paid_at ? relativeTime(r.paid_at) : ''}${r.paid_note ? ` · ${r.paid_note}` : ''}`;
    case 'DENIED':
      return `Reason: ${r.decision_note ?? ''}`;
    default:
      return '';
  }
}
