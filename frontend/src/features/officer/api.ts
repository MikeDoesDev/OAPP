import type {AbsenceRow, Attendance, EventRow, MemberDetail, MemberRow, QrMode} from '@/features/officer/types';
import {api, withQuery} from '@/lib/api';

/* Typed requests for the Officer Portal. Every one of these is refused by the server for non-officers. */

export type EventAttendanceResponse = {event: EventRow; attendance: Attendance[]; validCount: number};
export type RosterMember = {id: string; email: string; display_name: string; role: string; active: boolean};
export type JoinRequest = {id: string; email: string; display_name: string};
export type Invitation = {
  id: string;
  email: string | null;
  kind: 'personal' | 'group';
  expires_at: string;
  /** Personal: 1 once redeemed. Group: approved members. */
  uses: number;
  max_uses: number;
  /** Group requests waiting for an officer. */
  pending: number;
  revoked: boolean;
  state: 'active' | 'expired' | 'revoked' | 'exhausted';
  /** 'legacy' links were shown once and can only be replaced; 'signed' links can be copied again. */
  link_kind: 'legacy' | 'signed';
  created_at: string;
  created_by_name: string | null;
};
/** An invitation's link, from the roster-only copy and replace calls. */
export type InvitationLink = {token: string; path: string};

export const officerPaths = {
  events: (semesterId: string) => withQuery('/api/officer/events', {semesterId}),
  eventAttendance: (eventId: string) => `/api/officer/events/${eventId}/attendance`,
  attendanceCsv: (eventId: string) => `/api/officer/events/${eventId}/attendance.csv`,
  members: (semesterId: string) => withQuery('/api/officer/members', {semesterId}),
  memberPointsCsv: (semesterId: string) => `/api/officer/semesters/${semesterId}/member-points.csv`,
  member: (memberId: string, semesterId: string) => withQuery(`/api/officer/members/${memberId}`, {semesterId}),
  absences: (semesterId: string) => withQuery('/api/officer/absences', {semesterId}),
  pointRequests: (semesterId: string) => withQuery('/api/officer/point-requests', {semesterId}),
  waiting: (semesterId: string) => withQuery('/api/officer/waiting', {semesterId}),
  roster: '/api/officer/roster',
  joinRequests: '/api/officer/join-requests',
  invitations: '/api/officer/invitations',
  /** The event's check-in QR (PNG). The server looks up the token, so it never appears in this address. */
  qr: (eventId: string, version = 0) => `/api/officer/events/${eventId}/qr` + (version ? `?v=${version}` : ''),
  /** A rotating event's code right now, and its QR (PNG). */
  rotating: (eventId: string) => `/api/officer/events/${eventId}/rotating`,
  rotatingQr: (eventId: string) => `/api/officer/events/${eventId}/qr?rotating=1`,
};

/** When the shown code changes (expiresAt) and the server's clock, so the display counts down by the server's time. */
export type RotatingCode = {url: string; expiresAt: string; serverTime: string};

/** "Firesides: Nov 19" → "firesides-nov-19-check-in.png", for the Download QR button. */
export function qrFileName(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return (slug || 'event') + '-check-in.png';
}

export type NewEvent = {
  title: string;
  semesterId: string;
  /** The event's type; null for a typeless (attendance-only) event. */
  category: string | null;
  points: number;
  opensAt: string;
  closesAt: string;
  password: string | null;
  mandatory: boolean;
  location: string | null;
  lateAfter: string | null;
  /** Only when the event runs at a different time than check-in. */
  startsAt?: string | null;
  endsAt?: string | null;
};

export const createEvent = (event: NewEvent) => api.post<{id: string; token: string}>('/api/officer/events', event);
export const closeEvent = (id: string) => api.post<unknown>(`/api/officer/events/${id}/close`, {});
export const shareEvent = (id: string) => api.post<{token: string}>(`/api/officer/events/${id}/share`, {});
/** A new check-in link; the old link and printed QR codes stop working. */
export const replaceEventShare = (id: string) => api.post<{token: string}>(`/api/officer/events/${id}/share/replace`, {});
export const setQrMode = (id: string, mode: QrMode) => api.post<{qrMode: QrMode}>(`/api/officer/events/${id}/qr-mode`, {mode});
export const setEventPassword = (id: string, password: string | null) => api.post<unknown>(`/api/officer/events/${id}/password`, {password});
export type EventEdit = {
  title: string;
  opensAt: string;
  closesAt: string;
  allDay: boolean;
  location: string | null;
  earnsPoints: boolean;
  category: string | null;
  points: number | null;
  mandatory: boolean;
  lateAfter: string | null;
  /** Null for both: the event runs exactly when check-in is open. */
  startsAt: string | null;
  endsAt: string | null;
};
/** Full edit of one event (officers). */
export const editEvent = (id: string, edit: EventEdit) => api.post<{status: string; checkIns: number}>(`/api/officer/events/${id}/edit`, edit);
/** Bulk "Edit events" type value that clears the type (EventService.NO_TYPE). */
export const BULK_NO_TYPE = 'None';
/** Bulk "Edit events": a type (and points for point types) and/or mandatory on many events; null keeps each event's. */
export const bulkType = (body: {eventIds: string[]; type: string | null; points: number | null; mandatory: boolean | null}) =>
  api.post<{updated: number; unchanged?: number; withCheckIns: number}>('/api/officer/events/bulk-type', body);
export const setEventDetails = (id: string, details: {mandatory: boolean; location: string | null}) =>
  api.post<unknown>(`/api/officer/events/${id}/details`, details);

export const decideAbsence = (id: string, approve: boolean, note: string | null) =>
  api.post<unknown>(`/api/officer/absences/${id}/decide`, {approve, note});

export const decidePointRequest = (id: string, decision: {approve: boolean; points: number | null; note: string | null}) =>
  api.post<unknown>(`/api/officer/point-requests/${id}/decide`, decision);

export const setSemesterDates = (semesterId: string, startsOn: string, endsOn: string) =>
  api.post<unknown>(`/api/officer/semesters/${semesterId}/dates`, {startsOn, endsOn});

export const createSemester = (semester: {name: string; academicYear: string; startsOn: string; endsOn: string}) =>
  api.post<{id: string}>('/api/officer/semesters', semester);

/* ---- Settings: organization policy that officers can change without new code ---- */

export type Setting = {
  key: string;
  group: string;
  label: string;
  help: string;
  kind: 'CHOICE' | 'TOGGLE' | 'NUMBER' | 'TEXT';
  value: string;
  defaultValue: string;
  options: Array<{value: string; label: string}>;
  min: number;
  max: number;
  updatedAt: string | null;
  updatedByName: string | null;
  /** A problem the feature reports under this setting, such as Slack's last error (T39). */
  status?: {message: string; at: string} | null;
};

export const saveSetting = (key: string, value: string) => api.post<unknown>('/api/officer/settings/' + encodeURIComponent(key), {value});

/* ---- Gladiator Dash ---- */

export type GdActivityRow = {id: string; name: string; active: boolean; completions: number};

export const gdPaths = {
  activities: (semesterId: string) => withQuery('/api/officer/gd/activities', {semesterId}),
  complete: (semesterId: string) => withQuery('/api/officer/gd/complete', {semesterId}),
};

export const addGdActivity = (semesterId: string, name: string) => api.post<{id: string}>(gdPaths.activities(semesterId), {name});
export const setGdActivityActive = (id: string, active: boolean) => api.post<unknown>(`/api/officer/gd/activities/${id}/active`, {active});
export const updateMemberGd = (memberId: string, semesterId: string, record: {calls: number; blitz: boolean; activityIds: string[]; reason: string}) =>
  api.post<unknown>(withQuery(`/api/officer/members/${memberId}/gd`, {semesterId}), record);

/* ---- Late check-ins ---- */

export const setEventLateAfter = (id: string, lateAfter: string | null) => api.post<unknown>(`/api/officer/events/${id}/late`, {lateAfter});

/* ---- Semester lifecycle and storage ---- */

export const setSemesterClosed = (id: string, closed: boolean) => api.post<unknown>(`/api/officer/semesters/${id}/closed`, {closed});

export type Rollover = {name: string; academicYear: string; startsOn: string; endsOn: string; copyGdActivitiesFrom: string | null;
  /** The semester "Also close" closes. */
  previousSemester: string | null; closePrevious: boolean};
export const rolloverSemester = (input: Rollover) => api.post<{id: string; copiedActivities: number}>('/api/officer/semesters/rollover', input);

export type Storage = {
  databaseBytes: number;
  photoBytes: number;
  limitBytes: number;
  percentUsed: number;
  photos: Record<string, {bytes: number; count: number}>;
  retentionDays: number;
};

export type {AbsenceRow, Attendance, EventRow, MemberDetail, MemberRow, QrMode};
