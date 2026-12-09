import {api} from '@/lib/api';

export type PayoutMethod = 'VENMO' | 'ZELLE';
export type ReimbursementStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'DENIED' | 'WITHDRAWN';

/** One reimbursement, as the member and finance reviewers see it. spent_on comes from the DB: read it with dateOnly. */
export type Reimbursement = {
  id: string;
  purpose: string;
  amount_cents: number;
  spent_on: string;
  payout_method: PayoutMethod;
  /** Null once the clean-up removed it (officer decision 16). */
  payout_handle: string | null;
  status: ReimbursementStatus;
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  decided_by_name: string | null;
  paid_at: string | null;
  paid_note: string | null;
  paid_by_name: string | null;
  /** An optional receipt photo is attached (open it at receiptUrl). */
  has_receipt?: boolean;
  /** Reviewer queue only. */
  member_name?: string;
  member_id?: string;
};

export type SavedPayout = {method?: PayoutMethod; handle?: string};

export const financePaths = {
  mine: '/api/me/reimbursements',
  payout: '/api/me/payout',
  queue: '/api/finance/reimbursements',
  /** The Treasurer's spreadsheet (finance switch). Payout handles and receipts are never in it. */
  queueCsv: '/api/officer/reimbursements.csv',
};

export const submitReimbursement = (body: {purpose: string; amountCents: number; spentOn: string; payoutMethod: PayoutMethod; payoutHandle: string; savePayout: boolean}) =>
  api.post<{id: string}>(financePaths.mine, body);
/** The saved Venmo or Zelle (members and alumni). The server normalizes the handle and returns it. */
export const savePayout = (method: PayoutMethod, handle: string) => api.put<{method: PayoutMethod; handle: string}>(financePaths.payout, {method, handle});
export const forgetPayout = () => api.delete<unknown>(financePaths.payout, {});
export const withdrawReimbursement = (id: string) => api.post<unknown>(`/api/me/reimbursements/${id}/withdraw`, {});
export const decideReimbursement = (id: string, approve: boolean, note: string | null) =>
  api.post<unknown>(`/api/finance/reimbursements/${id}/decide`, {approve, note});
/** Adds the optional receipt photo to a waiting request (V41). */
export function uploadReceipt(id: string, file: File) {
  const form = new FormData();
  form.append('receipt', file);
  return api.postForm<unknown>(`/api/me/reimbursements/${id}/receipt`, form);
}
export const receiptUrl = (id: string) => `/api/reimbursements/${id}/receipt`;
export const markReimbursementPaid = (id: string, note: string | null) => api.post<unknown>(`/api/finance/reimbursements/${id}/paid`, {note});

/** "$1,234.56" → 123456. Null when it isn't a money amount with at most two decimals. String math, never floats. */
export function parseDollars(text: string): number | null {
  const s = text.replace(/[$,\s]/g, '');
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

const USD = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
export const formatCents = (cents: number) => USD.format(cents / 100);

/** The tag in each card's top-right corner (F5). Words, not just colour. */
export const STATUS: Record<ReimbursementStatus, {label: string; tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral'}> = {
  PENDING: {label: 'Waiting', tone: 'warning'},
  APPROVED: {label: 'Approved', tone: 'info'},
  PAID: {label: 'Paid', tone: 'success'},
  DENIED: {label: 'Denied', tone: 'danger'},
  WITHDRAWN: {label: 'Withdrawn', tone: 'neutral'},
};

export const payoutLabel = (method: PayoutMethod, handle: string | null) =>
  handle === null ? `${method === 'VENMO' ? 'Venmo' : 'Zelle'}: Removed`
  : method === 'VENMO' ? `Venmo @${handle}` : `Zelle ${/^\d{10}$/.test(handle) ? `(${handle.slice(0, 3)}) ${handle.slice(3, 6)}-${handle.slice(6)}` : handle}`;
