import {api} from '@/lib/api';
import type {GoalUnit} from '@/lib/units';

/* The Group tab: goals, logging and the group's activity feed. Only members of the same group can read these. */

/** DONE: one thing to finish. COUNT: an amount to reach, or a tally with no target. HABIT: an amount per week. */
export type GoalKind = 'DONE' | 'COUNT' | 'HABIT';

/** GROUP: the group sees it (the default). ONLY_ME: only its owner does, with its logs, photos and comments. */
export type GoalVisibility = 'GROUP' | 'ONLY_ME';

export type {GoalUnit};

export type GroupGoal = {
  id: string;
  member_id: string;
  display_name: string;
  title: string;
  kind: GoalKind;
  /** Missing from servers before T29: Times. Amounts are stored in the unit's steps (tenths of a mile; see lib/units). */
  unit?: GoalUnit;
  visibility?: GoalVisibility;
  /** A profile color preset's key (features/me/accents.ts), or none. */
  color?: string | null;
  emoji?: string | null;
  target: number | null;
  /** All-time total. */
  progress: number;
  /** What was logged since Monday (Central Time); what a habit is measured by. */
  week_progress: number;
  /** Whether any progress was ever logged: the unit is fixed from then on. */
  has_logs?: boolean;
  due_on: string | null;
  completed_at: string | null;
  mine: boolean;
  photo_count: number;
};

export type FeedItem = {
  id: string;
  kind: 'COMMENT' | 'PROGRESS' | 'CREATED' | 'COMPLETED';
  body: string | null;
  delta: number | null;
  created_at: string;
  member_id: string;
  display_name: string;
  has_photo: boolean;
  /** Changes when the photo is replaced. */
  photo_revision?: string | null;
  goal_id: string;
  goal_title: string;
  goal_kind: GoalKind;
  goal_unit?: GoalUnit;
  goal_target: number | null;
  goal_progress: number;
  cheers: number;
  cheered: boolean;
};

export type GroupMember = {
  id: string;
  display_name: string;
  has_photo: boolean;
  photo_revision?: string | null;
  /** When they last logged, set or finished a goal the group can see (T31's dot); missing from older servers. */
  last_activity?: string | null;
};

/** A teammate's week (T31): who they are and their latest update, for the same group only. Their goals come from the tracker (T32). */
export type TeammateWeek = {
  member: GroupMember;
  /** Their newest log, new goal or finished goal (never a comment), with its cheers; null when there's none. */
  latest: FeedItem | null;
};

/** Where the member stands on joining a group this semester. */
export type PlacementState = 'UNASSIGNED' | 'PENDING' | 'ASSIGNED' | 'DECLINED';

export type Placement = {
  state: PlacementState;
  requestId: string | null;
  requestedAt: string | null;
  decidedAt: string | null;
  /** The Leadership Officer's note on a decline. */
  note: string | null;
};

export type GroupHome = {
  assigned: boolean;
  memberId: string;
  group?: {id: string; name: string};
  members?: GroupMember[];
  goals?: GroupGoal[];
  feed?: FeedItem[];
  /** Missing from older servers; treat as UNASSIGNED when not assigned. */
  placement?: Placement;
};

/** A member waiting to be placed, as the Leadership Portal sees it. Oldest first. */
export type PendingPlacement = {
  id: string;
  member_id: string;
  /** The name members see. */
  name: string;
  /** The roster name, to tell apart two members with the same chosen name. */
  display_name: string;
  cc_year: number | null;
  requested_at: string;
};

export const requestPlacement = (semester: string) => api.post<Placement>(`/api/group/${semester}/placement`, {});
export const withdrawPlacement = (semester: string, requestId: string) =>
  api.post<Placement>(`/api/group/${semester}/placement/withdraw`, {requestId});
export const approvePlacement = (id: string, groupId: string) => api.post<{status: string}>(`/api/leadership/placements/${id}/approve`, {groupId});
export const declinePlacement = (id: string, note: string | null) => api.post<{status: string}>(`/api/leadership/placements/${id}/decline`, {note});

export type ArchivedGoal = {id: string; title: string; kind: GoalKind; unit?: GoalUnit; target: number | null; progress: number};

/** What the add and edit sheets send. Amounts are stored amounts (lib/units toStored). */
export type GoalFields = {
  title: string;
  target: number | null;
  dueOn: string | null;
  unit: GoalUnit;
  visibility: GoalVisibility;
  color: string | null;
  emoji: string | null;
};

export type NewGoal = GoalFields & {kind: GoalKind};

export const groupPaths = {
  home: (semester: string) => '/api/group/' + semester,
  archived: (semester: string) => `/api/group/${semester}/archived`,
  week: (semester: string, member: string) => `/api/group/${semester}/members/${member}/week`,
  /** A member's goal tracker (T32): yours, or a teammate's in the same group. */
  tracker: (semester: string, member?: string) => `/api/group/${semester}/tracker` + (member ? '?member=' + encodeURIComponent(member) : ''),
  placements: (semester: string) => `/api/leadership/${semester}/placements`,
};

export const createGoal = (semester: string, goal: NewGoal) => api.post<{id: string}>(`/api/group/${semester}/goals`, goal);
export const editGoal = (id: string, goal: GoalFields) => api.post<unknown>('/api/group/goals/' + id, goal);
export const logProgress = (id: string, amount: number, note: string | null) =>
  api.post<{progress: number; completed: boolean}>(`/api/group/goals/${id}/log`, {amount, note});
export const setGoalCompleted = (id: string, on: boolean) => api.post<unknown>(`/api/group/goals/${id}/complete`, {on});
export const setGoalArchived = (id: string, on: boolean) => api.post<unknown>(`/api/group/goals/${id}/archive`, {on});
export const commentOnGoal = (id: string, body: string) => api.post<unknown>(`/api/group/goals/${id}/comments`, {body});
export const cheerUpdate = (id: string, on: boolean) => api.post<unknown>(`/api/group/updates/${id}/cheer`, {on});
