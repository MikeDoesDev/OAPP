import {TabLinks} from '@/components/kit';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {PointRequestQueue} from '@/features/officer/PointRequestQueue';
import {AREA_LABELS, POINT_AREAS, isGdCategory, type RequestArea, type RequestQueues} from '@/features/officer/requests';
import {GdRequestQueue} from '@/features/gd/GdRequestQueue';
import {ReimbursementQueue} from '@/features/finance/ReimbursementQueue';
import {ReportedPosts} from '@/features/officer/ReportedPosts';

/** Officer Portal → Requests: one tab per area this officer decides (spec decisions 13–16). `onDecided` updates the waiting count. */
export function RequestsScreen({area, queues, onDecided}: {area: RequestArea; queues: RequestQueues; onDecided: () => void}) {
  const {areas, points, absences, gd, finance, reported, pointRows, absenceRows, gdRows, financeRows, reportedRows, counts} = queues;
  const pointsIn = (keep: (category: string | null) => boolean) => (pointRows ? pointRows.filter((r) => keep(r.category)) : null);
  const andCount = (refresh: () => void) => () => { refresh(); onDecided(); };
  const refreshAll = () => { points.refresh(); absences.refresh(); gd.refresh(); finance.refresh(); onDecided(); };
  const decidesPoints = areas.some((a) => a in POINT_AREAS);
  const showPoints = (area === 'all' && decidesPoints) || area in POINT_AREAS;
  const showGd = (area === 'all' || area === 'gd') && areas.includes('gd');
  const showAbsences = (area === 'all' && areas.includes('absences')) || area === 'absences';
  const showFinance = (area === 'all' || area === 'reimbursements') && areas.includes('reimbursements');
  const showReported = (area === 'all' || area === 'posts') && areas.includes('posts');
  const gdPointRows = pointsIn(isGdCategory);
  return (
    <>
      <TabLinks
        label="Request areas"
        variant="sub"
        tabs={areas.map((a) => ({to: '/officer/requests/' + a, label: AREA_LABELS[a], active: a === area, count: counts[a]}))}
      />
      {showPoints && (
        <PointRequestQueue
          title={area === 'all' ? 'Point requests' : AREA_LABELS[area] + ' point requests'}
          rows={area === 'all' ? pointRows : pointsIn((c) => c === POINT_AREAS[area as keyof typeof POINT_AREAS])}
          error={points.error}
          refresh={andCount(points.refresh)}
        />
      )}
      {showGd && <GdRequestQueue rows={gdRows} error={gd.error} refresh={refreshAll} />}
      {area === 'gd' && gdPointRows && gdPointRows.length > 0 && (
        <PointRequestQueue title="Older point requests for Gladiator Dash events" rows={gdPointRows} error={points.error} refresh={andCount(points.refresh)} />
      )}
      {showAbsences && <AbsenceQueue rows={absenceRows} error={absences.error} refresh={andCount(absences.refresh)} />}
      {showFinance && <ReimbursementQueue rows={financeRows} error={finance.error} refresh={andCount(finance.refresh)} />}
      {showReported && <ReportedPosts rows={reportedRows} error={reported.error} refresh={andCount(reported.refresh)} />}
    </>
  );
}
