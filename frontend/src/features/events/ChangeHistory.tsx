import {DataTable} from '@/components/kit';
import type {PointChange} from '@/features/events/api';
import {formatTime} from '@/lib/format';

const ACTION_LABEL: Record<string, string> = {
  POINT_ADJUSTMENT: 'Points adjusted',
  ATTENDANCE_MARKED_LATE: 'Marked late',
  ATTENDANCE_MARKED_ON_TIME: 'Marked on time',
  ATTENDANCE_ADDED: 'Attendance added',
  ATTENDANCE_REVOKED: 'Credit removed',
  ATTENDANCE_RESTORED: 'Credit restored',
};

const actionLabel = (action: string) => ACTION_LABEL[action] ?? action.charAt(0) + action.slice(1).toLowerCase().replaceAll('_', ' ');

/** Officer corrections to a member's points: what changed, why, when and who recorded it. */
export function ChangeHistory({changes}: {changes: PointChange[]}) {
  return (
    <DataTable
      label="Point corrections"
      rows={changes}
      rowKey={(c) => c.id}
      empty={<p className="muted">No corrections recorded.</p>}
      columns={[
        {header: 'Action', primary: true, cell: (c) => actionLabel(c.action)},
        {header: 'Category', cell: (c) => c.category},
        {header: 'Change', numeric: true, cell: (c) => (c.delta > 0 ? '+' : '') + c.delta},
        {header: 'Reason', cell: (c) => c.reason},
        {header: 'Recorded', cell: (c) => formatTime(c.created_at)},
        {header: 'Officer', cell: (c) => c.officer_name ?? 'Officer'},
      ]}
    />
  );
}
