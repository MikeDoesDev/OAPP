import {api, withQuery} from '@/lib/api';
import type {MemberEvent} from '@/features/events/api';
import type {Standing} from '@/features/progress/Pace';

/* Accountability buddies (T27): typed requests. Every endpoint answers 404 while officers have them switched off. */

/** Name and photo, as in the member directory. */
export type BuddyPerson = {id: string; display_name: string; has_photo: boolean; photo_revision: string | null};

export type BuddyState = {
  /** Below this attendance rate, a buddy's card turns amber. */
  alertPercent: number;
  buddy: {pairId: string; member: BuddyPerson; since: string; checkedInToday: boolean} | null;
  /** The invitation you sent, while it waits. */
  invited: {pairId: string; member: BuddyPerson} | null;
  /** Invitations waiting for you. */
  invitations: Array<{pairId: string; member: BuddyPerson; at: string}>;
};

/** An event as a buddy sees it: what and when, never the buddy's own record for it. */
export type BuddyEvent = Pick<MemberEvent, 'id' | 'title' | 'category' | 'points' | 'opens_at' | 'closes_at' | 'starts_at' | 'ends_at' | 'mandatory' | 'all_day' | 'status'>;

/** Everything a buddy sees of the other, and nothing more. */
export type BuddyView = {
  member: BuddyPerson;
  categories: Record<string, Standing>;
  /** Share of this semester's held events they attended; null before any. */
  attendancePercent: number | null;
  alertPercent: number;
  /** Events still ahead in categories they haven't finished, soonest first. */
  nextEvents: BuddyEvent[];
};

export const buddyPaths = {
  state: (semester: string) => withQuery('/api/buddies', {semesterId: semester}),
  view: (pairId: string) => '/api/buddies/' + pairId,
  search: (q: string) => withQuery('/api/buddies/search', {q}),
};

export const inviteBuddy = (semesterId: string, memberId: string) => api.post<{pairId: string}>('/api/buddies/invite', {semesterId, memberId});
export const acceptBuddy = (pairId: string) => api.post('/api/buddies/' + pairId + '/accept', {});
/** Ends a pair, declines an invitation or withdraws one. */
export const endBuddy = (pairId: string) => api.post('/api/buddies/' + pairId + '/end', {});
export const checkInBuddy = (pairId: string) => api.post<{message: string}>('/api/buddies/' + pairId + '/check-in', {});
export const searchBuddies = (q: string) => api.get<BuddyPerson[]>(buddyPaths.search(q));
