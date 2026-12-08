import {api, withQuery} from '@/lib/api';

/* Typed requests for events, check-in, attendance history and excused absences (member side). */

/** HAPPENING and ENDED are for calendar-only events, which have no check-in: nobody attends or misses them. */
export type EventStatus = 'ATTENDED' | 'LATE' | 'CREDIT_REMOVED' | 'OPEN' | 'UPCOMING' | 'MISSED' | 'EXCUSED' | 'NOT_ATTENDED' | 'CANCELLED' | 'HAPPENING' | 'ENDED';
export type AbsenceStatus = 'PENDING' | 'APPROVED' | 'DENIED';

export type MemberEvent = {
  id: string;
  title: string;
  /** Null for a calendar-only event. */
  category: string | null;
  points: number;
  /** The check-in window. */
  opens_at: string;
  closes_at: string;
  /** When the event itself happens; the server fills these from the window when they're the same (D2). */
  starts_at?: string;
  ends_at?: string;
  mandatory: boolean;
  /** CALENDAR: on the calendar for everyone, with no check-in or points. */
  kind?: 'POINTS' | 'CALENDAR';
  all_day?: boolean;
  location: string | null;
  status: EventStatus;
  awarded_points: number | null;
  absence_status: AbsenceStatus | null;
  absence_note: string | null;
  can_request_absence: boolean;
  late_after?: string | null;
  /** The event has a point requirement (see /api/me/requirements). */
  restricted?: boolean;
};

/** A square in the attendance bar: WAITING = an excuse or point request an officer hasn't decided yet. */
export type RecordStatus = EventStatus | 'WAITING';

export type AttendanceSummary = {
  mandatoryHeld: number;
  mandatoryAttended: number;
  excused: number;
  unexcused: number;
  streak: number;
  ratePercent: number | null;
  /** The last 8 mandatory events, oldest first. */
  recent: RecordStatus[];
  /** Held events with check-in this semester, minus excused and waiting ones. */
  semesterCounted: number;
  semesterAttended: number;
  semesterPercent: number | null;
  highAttendance: boolean;
  highPercent: number;
};

export type EventsResponse = {events: MemberEvent[]; summary: AttendanceSummary};

export type AbsenceRequest = {
  id: string;
  title: string;
  opens_at: string;
  reason: string;
  status: AbsenceStatus | 'WITHDRAWN';
  submitted_at: string;
  decision_note: string | null;
  decided_by_name: string | null;
};

export type AttendanceRecord = {
  id: string;
  title: string;
  /** Null for a typeless check-in event (a chapter meeting, Phase 2). */
  category: string | null;
  awarded_points: number;
  recorded_at: string;
  revoked: boolean;
  source: string;
  reason?: string;
  late?: boolean;
  event_id?: string;
};

export type PointChange = {id: string; action: string; category: string; delta: number; reason: string; created_at: string; officer_name?: string};

/** What the QR landing page shows before the member confirms. */
export type CheckInEvent = {
  id: string;
  title: string;
  category: string;
  points: number;
  opens_at: string;
  closes_at: string;
  closed: boolean;
  password_required?: boolean;
  mandatory?: boolean;
  location?: string | null;
  /** Check-ins after this time are labeled Late. Null or missing: no late cutoff. */
  late_after?: string | null;
  kind?: 'POINTS' | 'CALENDAR';
};

/** awardedPoints is present when credit was just recorded; it can be 0 for a late check-in. */
export type CheckInResult = {status: 'ACCEPTED' | 'ACCEPTED_LATE' | 'ALREADY_RECORDED'; awardedPoints?: number | null};

export const eventPaths = {
  list: (semesterId: string) => withQuery('/api/me/events', {semesterId}),
  absences: (semesterId: string) => withQuery('/api/me/absences', {semesterId}),
  attendance: (semesterId: string) => withQuery('/api/me/attendance', {semesterId}),
  changes: (semesterId: string) => withQuery('/api/me/changes', {semesterId}),
};

export const loadCheckIn = (token: string) => api.get<CheckInEvent>('/api/check-ins/' + encodeURIComponent(token));

/** code: the ?c= of a rotating QR code shown on a screen; null for a lasting link. */
export const checkIn = (token: string, password: string, code: string | null) =>
  api.post<CheckInResult>('/api/check-ins/' + encodeURIComponent(token), {password, code});

export const requestAbsence = (eventId: string, reason: string) => api.post<{id: string}>('/api/me/absences', {eventId, reason});

export const withdrawAbsence = (id: string) => api.post<unknown>('/api/me/absences/' + id + '/withdraw', {});
