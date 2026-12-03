import {TabLinks} from '@/components/kit';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {PointRequestQueue} from '@/features/officer/PointRequestQueue';
import {AREA_LABELS, POINT_AREAS, isGdCategory, type RequestArea, type RequestQueues} from '@/features/officer/requests';
import {GdRequestQueue} from '@/features/gd/GdRequestQueue';

/** Officer Portal → Requests: one tab per area this officer decides (spec decisions 13–16). */
export function RequestsScreen({area, queues}: {area: RequestArea; queues: RequestQueues}) {
  const {areas, points, absences, gd, pointRows, absenceRows, gdRows, counts} = queues;
  const pointsIn = (keep: (category: string | null) => boolean) => (pointRows ? pointRows.filter((r) => keep(r.category)) : null);
  const refreshAll = () => { points.refresh(); absences.refresh(); gd.refresh(); };
  const showPoints = area === 'all' || area in POINT_AREAS;
  const showGd = (area === 'all' || area === 'gd') && areas.includes('gd');
  const showAbsences = area === 'all' || area === 'absences';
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
          refresh={points.refresh}
        />
      )}
      {showGd && <GdRequestQueue rows={gdRows} error={gd.error} refresh={refreshAll} />}
      {area === 'gd' && gdPointRows && gdPointRows.length > 0 && (
        <PointRequestQueue title="Older point requests for Gladiator Dash events" rows={gdPointRows} error={points.error} refresh={points.refresh} />
      )}
      {showAbsences && <AbsenceQueue rows={absenceRows} error={absences.error} refresh={absences.refresh} />}
    </>
  );
}
