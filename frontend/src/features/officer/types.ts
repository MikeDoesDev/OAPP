import type {PaceStatus} from '@/features/progress/Pace';

export type EventRow = {
  id: string;
  semester_id: string;
  title: string;
  category: string;
  points: number;
  opens_at: string;
  closes_at: string;
  closed: boolean;
  password_required: boolean;
  attendee_count: number;
  mandatory?: boolean;
  location?: string | null;
};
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
