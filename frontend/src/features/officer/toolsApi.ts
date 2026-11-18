import {api} from '@/lib/api';

export type RoleMember = {id: string; display_name: string; role: string; active: boolean; leadership: boolean; positions?: string[]};
export type Position = {key: string; title: string};
export type AuditRow = {
  id: string;
  source: string;
  action: string;
  detail: string;
  created_at: string;
  officer_name: string;
  member_name: string | null;
};
export type AuditPage = {rows: AuditRow[]; total: number; page: number; size: number; actions: string[]};
export type Dashboard = {
  atRisk: {id: string; display_name: string; unexcused: number}[];
  pendingAbsences: number;
  pendingRequests: number;
  pendingJoins: number;
  upcoming: {id: string; title: string; opens_at: string; location: string | null}[];
  lastEvent: {id: string; title: string; attended: number} | null;
};
export const toolsPaths = {
  roles: (semester: string) => `/api/officer/roles?semesterId=${encodeURIComponent(semester)}`,
  positions: '/api/officer/positions',
  dashboard: (semester: string) => `/api/officer/dashboard?semesterId=${encodeURIComponent(semester)}`,
};
export const changeRole = (id: string, role: 'officer' | 'leadership', semesterId: string, grant: boolean) =>
  api.post<{changed: boolean}>(`/api/officer/roles/${id}`, {role, semesterId, grant});

/** Give (hold) or take away one position. Admin only (any officer until the first Admin exists). */
export const setPosition = (memberId: string, position: string, hold: boolean) =>
  api.post<{changed: boolean}>(`/api/officer/positions/${memberId}`, {position, hold});
