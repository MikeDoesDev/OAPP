import type {PermissionChecks} from '@/app/session';
import {officerPaths, type AbsenceRow} from '@/features/officer/api';
import type {QueueRequest} from '@/features/officer/PointRequestQueue';
import {gdRequestPaths, type GdRequest} from '@/features/gd/api';
import {financePaths, type Reimbursement} from '@/features/finance/api';
import {postReportPaths, type ReportedPost} from '@/features/officer/ReportedPosts';
import {ACTIVE, useLiveQuery} from '@/lib/useLiveQuery';

export type RequestArea = 'all' | 'service' | 'brotherhood' | 'leadership' | 'gd' | 'absences' | 'reimbursements' | 'posts';
export const AREA_LABELS: Record<RequestArea, string> = {
  all: 'All', service: 'Service', brotherhood: 'Brotherhood', leadership: 'Leadership', gd: 'Gladiator Dash', absences: 'Absences',
  reimbursements: 'Reimbursements', posts: 'Reported posts',
};
export const POINT_AREAS = {service: 'Service', brotherhood: 'Brotherhood', leadership: 'Leadership'} as const;
export const isGdCategory = (c: string | null | undefined) => c === 'Gladiator Dash' || c === 'Sponsorship Blitz';

/** The tabs this officer sees (spec decision 13). Empty means they decide nothing, e.g. Social. */
export function visibleAreas(perms: PermissionChecks): RequestArea[] {
  const areas: RequestArea[] = [];
  for (const [area, category] of Object.entries(POINT_AREAS)) if (perms.canDecide(category)) areas.push(area as RequestArea);
  if (perms.canReviewGd) areas.push('gd');
  if (perms.can('requests_all') || perms.can('gd') || areas.some((a) => a in POINT_AREAS)) areas.push('absences');
  if (perms.canFinance) areas.push('reimbursements');
  if (perms.can('posts')) areas.push('posts');
  return areas.length > 0 ? ['all', ...areas] : [];
}

const list = <T,>(data: unknown): T[] | null => (Array.isArray(data) ? (data as T[]) : null);
const waiting = (rows: Array<{status: string}> | null) => (rows ?? []).filter((r) => r.status === 'PENDING').length;

/** The queues (points, absences, GD, reimbursements, reported posts), trimmed to what this officer may decide, with waiting counts per area. */
export function useRequestQueues(semester: string | null, perms: PermissionChecks, officer: boolean) {
  const areas = visibleAreas(perms);
  const on = officer && !!semester && areas.length > 0;
  const points = useLiveQuery<QueueRequest[]>(on ? officerPaths.pointRequests(semester!) : null, ACTIVE);
  const absences = useLiveQuery<AbsenceRow[]>(on && areas.includes('absences') ? officerPaths.absences(semester!) : null, ACTIVE);
  const gd = useLiveQuery<GdRequest[]>(on && perms.canReviewGd ? gdRequestPaths.queue(semester!) : null, ACTIVE);
  const pointRows = list<QueueRequest>(points.data)?.filter((r) => perms.canDecide(r.category)) ?? null;
  const absenceRows = list<AbsenceRow>(absences.data)?.filter((r) => perms.canDecideArea(r.category)) ?? null;
  const gdRows = list<GdRequest>(gd.data);
  const finance = useLiveQuery<Reimbursement[]>(on && perms.canFinance ? financePaths.queue : null, ACTIVE);
  const financeRows = list<Reimbursement>(finance.data);
  // Both steps need the Treasurer: approving a waiting request and paying an approved one.
  const toAct = (financeRows ?? []).filter((r) => r.status === 'PENDING' || r.status === 'APPROVED').length;
  const reported = useLiveQuery<ReportedPost[]>(on && perms.can('posts') ? postReportPaths.list : null, ACTIVE);
  const reportedRows = list<ReportedPost>(reported.data);
  const inArea = (category: string) => (pointRows ?? []).filter((r) => r.category === category);
  const counts: Record<RequestArea, number> = {
    service: waiting(inArea('Service')),
    brotherhood: waiting(inArea('Brotherhood')),
    leadership: waiting(inArea('Leadership')),
    gd: waiting(gdRows) + waiting((pointRows ?? []).filter((r) => isGdCategory(r.category))),
    absences: waiting(absenceRows),
    reimbursements: toAct,
    posts: reportedRows?.length ?? 0,
    all: waiting(pointRows) + waiting(gdRows) + waiting(absenceRows) + toAct + (reportedRows?.length ?? 0),
  };
  return {areas, points, absences, gd, finance, reported, pointRows, absenceRows, gdRows, financeRows, reportedRows, counts};
}
export type RequestQueues = ReturnType<typeof useRequestQueues>;
