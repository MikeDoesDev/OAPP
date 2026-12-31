import {api} from '@/lib/api';
import type {GoalUnit} from '@/lib/units';

/* The Group tab: weekly goals and the group's activity feed. Only members of the same group can read these. */

/** HABIT: "N times this week", a box per time. DONE: "Done by a day", one box. */
export type GoalKind = 'HABIT' | 'DONE';

/** GROUP: the group sees it (the default). ONLY_ME: only its owner does, with its ticks, photos and comments. */
export type GoalVisibility = 'GROUP' | 'ONLY_ME';

/** One of this week's goals (T42). */
export type GroupGoal = {
  id: string;
  member_id: string;
  display_name: string;
  title: string;
  kind: GoalKind;
  visibility: GoalVisibility;
  /** A profile color preset's key (features/me/accents.ts), or none. */
  color: string | null;
  emoji: string | null;
  /** How many boxes it has. */
  target: number;
  /** The ticked boxes, from 1. */
  boxes: number[];
  /** The due day of a DONE goal, "2026-12-08". */
  due_on: string | null;
  completed_at: string | null;
  mine: boolean;
  photo_count: number;
};

/** Goals set before T42 counted times or amounts, and could also be a number to reach (COUNT). */
export type EarlierKind = GoalKind | 'COUNT';

export type EarlierGoal = {
  id: string;
  title: string;
  kind: EarlierKind;
  unit: GoalUnit;
  visibility: GoalVisibility;
  emoji: string | null;
  target: number | null;
  /** All-time total, in the unit's stored steps (lib/units). */
  progress: number;
  completed_at: string | null;
  archived: boolean;
  photo_count: number;
};

/** Your own past weeks, newest first, counting boxes; and your goals from before weekly goals. */
export type GoalHistory = {weeks: Array<{week_of: string; done: number; total: number}>; earlier: EarlierGoal[]};

export type FeedItem = {
  id: string;
  kind: 'COMMENT' | 'PROGRESS' | 'CREATED' | 'COMPLETED';
  body: string | null;
  delta: number | null;
  /** A box ticked on a weekly goal (T42); otherwise an amount logged before that. */
  ticked?: boolean;
  created_at: string;
  member_id: string;
  display_name: string;
  has_photo: boolean;
  /** Changes when the photo is replaced. */
  photo_revision?: string | null;
  goal_id: string;
  goal_title: string;
  goal_kind: EarlierKind;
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
  /** When they last ticked, set or finished a goal the group can see (T31's dot); missing from older servers. */
  last_activity?: string | null;
};

/** A teammate's week (T31): who they are, their goals this week and their latest update, for the same group only. */
export type TeammateWeek = {
  member: GroupMember;
  goals: GroupGoal[];
  /** Their newest tick, new goal or finished goal (never a comment), with its cheers; null when there's none. */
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
  /** This week's Monday and today, in Central Time, from the server's clock. */
  weekOf?: string;
  today?: string;
  goals?: GroupGoal[];
  /** How many of last week's goals "Copy last week's goals" would add. */
  copyable?: number;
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

/** What the goal sheet sends: `target` boxes for HABIT, `dueDay` (1 Monday to 7 Sunday) for DONE. */
export type GoalFields = {
  title: string;
  target: number | null;
  dueDay: number | null;
  visibility: GoalVisibility;
  color: string | null;
  emoji: string | null;
};

export const groupPaths = {
  home: (semester: string) => '/api/group/' + semester,
  weeks: (semester: string) => `/api/group/${semester}/weeks`,
  week: (semester: string, member: string) => `/api/group/${semester}/members/${member}/week`,
  placements: (semester: string) => `/api/leadership/${semester}/placements`,
};

export const createGoal = (semester: string, goal: GoalFields & {kind: GoalKind}) => api.post<{id: string}>(`/api/group/${semester}/goals`, goal);
export const copyLastWeek = (semester: string) => api.post<{copied: number}>(`/api/group/${semester}/goals/copy`, {});
export const editGoal = (id: string, goal: GoalFields) => api.post<unknown>('/api/group/goals/' + id, goal);
export const tickBox = (id: string, box: number, on: boolean) => api.post<{done: number; completed: boolean}>(`/api/group/goals/${id}/boxes/${box}`, {on});
export const removeGoal = (id: string) => api.post<unknown>(`/api/group/goals/${id}/remove`, {});
export const hideGoal = (id: string) => api.post<unknown>(`/api/group/goals/${id}/hide`, {});
export const commentOnGoal = (id: string, body: string) => api.post<unknown>(`/api/group/goals/${id}/comments`, {body});
export const cheerUpdate = (id: string, on: boolean) => api.post<unknown>(`/api/group/updates/${id}/cheer`, {on});
