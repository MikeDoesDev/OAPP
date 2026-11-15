import type {Standing} from '@/features/progress/Pace';
import {withQuery} from '@/lib/api';

/* A member's standing for a semester. Members get their own from /api/me/progress; officers get the same shape for any member. */

export type GdActivity = {id: string; name: string; active: boolean; done: boolean};

/** Gladiator Dash checklist. Recorded by officers; members only read it. */
export type GdStatus = {
  calls: number;
  callsRequired: number;
  blitz: boolean;
  activitiesDone: number;
  activitiesRequired: number;
  activities: GdActivity[];
  complete: boolean;
};

/** Semi eligibility. POLICY_NOT_CONFIGURED until officers decide whether Gladiator Dash counts. */
export type Eligibility = 'POLICY_NOT_CONFIGURED' | 'ELIGIBLE' | 'NOT_YET';

export type Progress = {
  categories: Record<string, Standing>;
  semester?: {startsOn: string | null; endsOn: string | null};
  gd?: GdStatus;
  eligibility: Eligibility;
  eligibilityRequiresGd?: boolean;
};

export const progressPaths = {
  mine: (semesterId: string) => withQuery('/api/me/progress', {semesterId}),
  ofMember: (memberId: string, semesterId: string) => withQuery(`/api/officer/members/${memberId}/standing`, {semesterId}),
};
