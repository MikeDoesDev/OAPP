import type {Standing} from '@/features/progress/Pace';
import {withQuery} from '@/lib/api';

/* A member's standing for a semester. Members get their own from /api/me/progress; officers get the same shape for any member. */

/** A qualifying activity already done: a Gladiator Dash check-in, an approved off-calendar request, or the old list. */
export type GdDoneActivity = {key: string; name: string; on: string | null; source: 'EVENT' | 'OTHER' | 'LIST'};
/** The old activity list (before December 2026). Only the officer form uses it. */
export type GdActivity = {id: string; name: string; active: boolean; done: boolean};

/** Gladiator Dash checklist. Members ask for credit; reviewers approve. */
export type GdStatus = {
  calls: number;
  callsRequired: number;
  blitz: boolean;
  activitiesDone: number;
  activitiesRequired: number;
  activities: GdDoneActivity[];
  legacyActivities: GdActivity[];
  complete: boolean;
};

export type Progress = {
  categories: Record<string, Standing>;
  /** Points asked for in requests not decided yet, by category. Not part of "earned". */
  pending?: Record<string, number>;
  semester?: {startsOn: string | null; endsOn: string | null};
  gd?: GdStatus;
};

export type RequirementStanding = {
  categories: Array<{category: string; required: number; earned: number; short: number}>;
  gdRequired: boolean;
  gdComplete: boolean;
  qualifies: boolean;
};

/** A restricted event and where the signed-in member stands against its point bar. */
export type MyRequirement = {
  eventId: string;
  title: string;
  opensAt: string;
  location: string | null;
  /** Calendar date, e.g. "2026-12-01": points must be earned by the end of this day. */
  deadline: string;
  deadlinePassed: boolean;
  blockCheckIn: boolean;
  note: string | null;
  standing: RequirementStanding;
};

export const progressPaths = {
  requirements: (semesterId: string) => withQuery('/api/me/requirements', {semesterId}),
  mine: (semesterId: string) => withQuery('/api/me/progress', {semesterId}),
  ofMember: (memberId: string, semesterId: string) => withQuery(`/api/officer/members/${memberId}/standing`, {semesterId}),
};
