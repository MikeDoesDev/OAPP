import type {PaceStatus} from '@/features/progress/Pace';

export type EventRow = {
  id: string;
  semester_id: string;
  title: string;
  /** Null for a calendar-only event. */
  category: string | null;
  points: number;
  /** The check-in window. */
  opens_at: string;
  closes_at: string;
  /** The event's own time when it differs from the window (D2); null when they're the same. */
  starts_at?: string | null;
  ends_at?: string | null;
  closed: boolean;
  password_required: boolean;
  kind?: 'POINTS' | 'CALENDAR';
  all_day?: boolean;
  attendee_count: number;
  mandatory?: boolean;
  location?: string | null;
  late_after?: string | null;
  restricted?: boolean;
  /** STATIC: the lasting link and printed QR codes. ROTATING: a code on a screen that changes every 30 s. */
  qr_mode?: QrMode;
};
export type QrMode = 'STATIC' | 'ROTATING';
export type MemberRow = {
  id: string;
  display_name: string;
  email: string;
  active: boolean;
  service: number;
  brotherhood: number;
  leadership: number;
  unexcused?: number;
  service_pace?: PaceStatus;
  brotherhood_pace?: PaceStatus;
  leadership_pace?: PaceStatus;
};

/** datetime-local value (the officer's own timezone) for an ISO timestamp, or '' when there is none. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export type Attendance = {
  id: string;
  member_id?: string;
  display_name?: string;
  email?: string;
  title?: string;
  recorded_at: string;
  awarded_points: number;
  category: string;
  source: string;
  revoked: boolean;
  late?: boolean;
  reason?: string;
};
export type Change = {
  id: string;
  action: string;
  category: string;
  delta: number;
  reason: string;
  created_at: string;
  officer_name?: string;
};
export type MemberDetail = {
  member: MemberRow;
  progress: {categories: Record<string, {earned: number; required: number; remaining: number}>};
  attendance: Attendance[];
  changes: Change[];
};

export type SemesterRow = {id: string; name: string; starts_on: string | null; ends_on: string | null};

export type Appointee = {member_id: string; display_name: string; email: string; appointed_at: string; appointed_by_name: string | null};

export type AbsenceRow = {
  id: string;
  title: string;
  /** The event's area; absences are decided by it (spec decision 16). */
  category: string | null;
  opens_at: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED';
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  decided_by_name: string | null;
  member_name: string;
  member_email: string;
  attended: boolean;
};
