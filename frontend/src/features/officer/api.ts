import type {AbsenceRow, Attendance, EventRow, MemberDetail, MemberRow} from '@/features/officer/types';
import {api, withQuery} from '@/lib/api';

/* Typed requests for the Officer Portal. Every one of these is refused by the server for non-officers. */

export type EventAttendanceResponse = {event: EventRow; attendance: Attendance[]; validCount: number};
export type RosterMember = {id: string; email: string; display_name: string; role: string; active: boolean};
export type JoinRequest = {id: string; email: string; display_name: string};
export type Invitation = {id: string; email: string | null; expires_at: string; uses: number; max_uses: number; revoked: boolean};

export const officerPaths = {
  events: (semesterId: string) => withQuery('/api/officer/events', {semesterId}),
  eventAttendance: (eventId: string) => `/api/officer/events/${eventId}/attendance`,
  members: (semesterId: string) => withQuery('/api/officer/members', {semesterId}),
  member: (memberId: string, semesterId: string) => withQuery(`/api/officer/members/${memberId}`, {semesterId}),
  absences: (semesterId: string) => withQuery('/api/officer/absences', {semesterId}),
  pointRequests: (semesterId: string) => withQuery('/api/officer/point-requests', {semesterId}),
  roster: '/api/officer/roster',
  joinRequests: '/api/officer/join-requests',
  invitations: '/api/officer/invitations',
  qr: (token: string) => '/api/officer/qr/' + token,
};

export type NewEvent = {
  title: string;
  semesterId: string;
  category: string;
  points: number;
  opensAt: string;
  closesAt: string;
  password: string | null;
  mandatory: boolean;
  location: string | null;
};

export const createEvent = (event: NewEvent) => api.post<{id: string; token: string}>('/api/officer/events', event);
export const closeEvent = (id: string) => api.post<unknown>(`/api/officer/events/${id}/close`, {});
export const shareEvent = (id: string) => api.post<{token: string}>(`/api/officer/events/${id}/share`, {});
export const setEventPassword = (id: string, password: string | null) => api.post<unknown>(`/api/officer/events/${id}/password`, {password});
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

export type {AbsenceRow, Attendance, EventRow, MemberDetail, MemberRow};
