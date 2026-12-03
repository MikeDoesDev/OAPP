import {api, withQuery} from '@/lib/api';

export type GdKind = 'CALL' | 'BLITZ' | 'ACTIVITY';

/** One Gladiator Dash request, as the member and the reviewers see it. Dates come from the DB: read them with dateOnly. */
export type GdRequest = {
  id: string;
  kind: GdKind;
  happened_on: string;
  contact_name: string | null;
  company: string | null;
  event_id: string | null;
  event_title: string | null;
  other_name: string | null;
  details: string | null;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'WITHDRAWN';
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  decided_by_name: string | null;
  /** Reviewer queue only. */
  member_name?: string;
};

export type NewGdRequest = {
  semesterId: string;
  kind: GdKind;
  happenedOn?: string | null;
  contactName?: string | null;
  company?: string | null;
  eventId?: string | null;
  otherName?: string | null;
  details?: string | null;
};

export const gdRequestPaths = {
  mine: (semesterId: string) => withQuery('/api/me/gd-requests', {semesterId}),
  queue: (semesterId: string) => withQuery('/api/gd/requests', {semesterId}),
};

export const submitGdRequest = (body: NewGdRequest) => api.post<{id: string}>('/api/me/gd-requests', body);
export const withdrawGdRequest = (id: string) => api.post<unknown>(`/api/me/gd-requests/${id}/withdraw`, {});
export const decideGdRequest = (id: string, approve: boolean, note: string | null) =>
  api.post<unknown>(`/api/gd/requests/${id}/decide`, {approve, note});

/** One line naming a request, for the member's list and the reviewer queue. */
export function gdRequestSummary(r: GdRequest): string {
  if (r.kind === 'CALL') return `Call with ${r.contact_name}${r.company ? ` (${r.company})` : ''}`;
  if (r.kind === 'BLITZ') return `Sponsorship Blitz: ${r.event_title ?? r.other_name}`;
  return `Activity: ${r.event_title ?? r.other_name}`;
}

export const GD_STATUS_LABEL: Record<GdRequest['status'], string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  DENIED: 'Denied',
  WITHDRAWN: 'Withdrawn',
};
