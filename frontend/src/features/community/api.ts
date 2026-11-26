import {api} from '@/lib/api';

export const communityBase = '/api/community';
export type CommunitySummary = {officer: boolean; memberId: string; unread: number; defaultAnonymous: boolean; defaultThreshold: number};
export type Reaction = 'like' | 'celebrate' | 'thanks' | 'none';
export type Reply = {id: string; body: string; author: string; author_id: string; created_at: string};
export type Post = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  author: string;
  unread: boolean;
  created_at: string;
  updated_at: string;
  reactions: {reaction: Reaction; count: number; mine: boolean}[];
  replies: Reply[];
  replyCount: number;
};
export type Poll = {
  id: string;
  question: string;
  opens_at: string;
  closes_at: string;
  anonymous: boolean;
  hide_until_close: boolean;
  threshold: number | null;
  status: 'scheduled' | 'open' | 'closed';
  voted: boolean;
  resultsVisible: boolean;
  total?: number;
  outcome?: 'pending' | 'passed' | 'not_passed' | 'no_votes';
  options: {id: string; label: string; count?: number; voters?: {id: string; name: string}[]}[];
};
export type DocumentReport = {id: string; note: string; created_at: string; reported_by: string};
export type DocumentLink = {
  id: string;
  title: string;
  category: string;
  url: string;
  description?: string | null;
  /** Pinned essentials come first. */
  pinned?: boolean;
  /** 'officers' documents are only ever sent to officers. */
  audience?: 'members' | 'officers';
  /** The position that looks after it (key and title). */
  steward_position?: string | null;
  steward_title?: string | null;
  /** Calendar date, e.g. "2026-11-01". */
  reviewed_on?: string | null;
  /** Officers only: problem reports not yet handled. */
  open_reports?: number;
  reports?: DocumentReport[];
};
export type PostInput = Pick<Post, 'title' | 'body' | 'pinned'>;
export type PollInput = {
  question: string;
  options: string[];
  opensAt: string;
  closesAt: string;
  anonymous: boolean;
  hideUntilClose: boolean;
  amendment: boolean;
  threshold: number | null;
};
export type DocumentInput = {
  title: string;
  category: string;
  url: string;
  description: string | null;
  pinned: boolean;
  audience: 'members' | 'officers';
  stewardPosition: string | null;
  reviewedOn: string | null;
};
export const communityApi = {
  savePost: (input: PostInput, id?: string) => api.post<{id: string}>(`${communityBase}/posts${id ? '/' + id : ''}`, input),
  read: (id: string) => api.post(`${communityBase}/posts/${id}/read`, {}),
  react: (id: string, reaction: Reaction) => api.post(`${communityBase}/posts/${id}/reaction`, {reaction}),
  reply: (id: string, body: string) => api.post(`${communityBase}/posts/${id}/replies`, {body}),
  createPoll: (input: PollInput) => api.post<{id: string}>(`${communityBase}/polls`, input),
  vote: (id: string, optionId: string) => api.post(`${communityBase}/polls/${id}/vote`, {optionId}),
  saveDocument: (input: DocumentInput, id?: string) => api.post<{id: string}>(`${communityBase}/documents${id ? '/' + id : ''}`, input),
  /** Any member: say a document is broken, outdated or not shared with them. */
  reportDocument: (id: string, note: string) => api.post(`${communityBase}/documents/${id}/report`, {note}),
  /** Officers: mark a document's open reports as handled. */
  resolveReports: (id: string) => api.post<{resolved: number}>(`${communityBase}/documents/${id}/reports/resolve`, {}),
  remove: (kind: 'posts' | 'replies' | 'documents', id: string, reason: string) => api.post(`${communityBase}/${kind}/${id}/remove`, {reason}),
};
