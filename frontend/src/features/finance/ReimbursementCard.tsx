import type {ReactNode} from 'react';
import {Badge} from '@/components/kit';
import {STATUS, formatCents, payoutLabel, receiptUrl, type Reimbursement} from '@/features/finance/api';
import {calendarDay, dateOnly, relativeTime} from '@/lib/format';
import './finance.css';

/**
 * One request as its own card (F5). `level` keeps headings in order: 2 on its own page, 3 inside a section.
 * Card content: what it was for, the tag top-right, the amount, and one line on what happens next.
 * Reviewers see the member's name and the payout line, which they need to send the money.
 */
export function ReimbursementCard({r, level = 3, children}: {r: Reimbursement; level?: 2 | 3; children?: ReactNode}) {
  const s = STATUS[r.status];
  const Heading = level === 2 ? 'h2' : 'h3';
  const titleId = `reimbursement-${r.id}`;
  return (
    <article className="money-card" aria-labelledby={titleId}>
      <div className="money-top">
        <Heading id={titleId}>{r.purpose}</Heading>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="money-amount">{formatCents(r.amount_cents)}</p>
      <p className="muted small">
        {r.member_name ? <>{r.member_name} · </> : null}
        {calendarDay(dateOnly(r.spent_on))} · {payoutLabel(r.payout_method, r.payout_handle)}
      </p>
      <p className="small money-next">{nextLine(r)}</p>
      {r.has_receipt && (
        <a className="money-receipt small" href={receiptUrl(r.id)} target="_blank" rel="noreferrer">
          View receipt<span className="sr-only"> for {r.purpose}</span>
        </a>
      )}
      {children}
    </article>
  );
}

function nextLine(r: Reimbursement): string {
  switch (r.status) {
    case 'PENDING':
      return `Sent ${relativeTime(r.submitted_at)}. Waiting for the Treasurer.`;
    case 'APPROVED':
      return `Approved by ${r.decided_by_name ?? 'the Treasurer'}. Payment is on its way.`;
    case 'PAID':
      return `Paid ${r.paid_at ? relativeTime(r.paid_at) : ''}${r.paid_note ? `: ${r.paid_note}` : '.'}`;
    case 'DENIED':
      return `Denied: ${r.decision_note ?? ''}`;
    default:
      return 'Withdrawn.';
  }
}
