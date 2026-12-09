import {createContext, useContext} from 'react';

export type Member = {
  id: string;
  displayName: string;
  role: 'member' | 'officer';
  /** Position keys held, e.g. ['admin', 'president']. */
  positions?: string[];
  /** May use Admin-only tools: an Admin, or any officer while nobody is Admin yet. */
  canAdmin?: boolean;
  adminExists?: boolean;
  /** What their positions let them do (see Permission). Missing from older servers: treat an officer as allowed everything. */
  permissions?: Permission[];
  /** Graduated (docs/decisions.md D6d): only People and their own profile; the server refuses everything else. */
  alumnus?: boolean;
  /** Scoped roles held today (docs/decisions.md D1): 'head_cca', 'cca', 'gd_marketing', 'gd_logistics'. Never officer access. */
  responsibilities?: string[];
  /** Accountability buddies are switched on for them (T27); otherwise Me says they're coming soon. */
  buddies?: boolean;
};

export const PERMISSIONS = ['events_all', 'events_brotherhood', 'events_service', 'events_leadership', 'requests_all', 'requests_brotherhood',
  'requests_service', 'requests_leadership', 'points_correct', 'gd', 'posts', 'challenges', 'roster', 'semesters', 'positions', 'finance'] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Permission checks for one signed-in member. The server enforces the same rules; these only hide what won't work. */
export function permissionChecks(member: Member) {
  const perms: readonly string[] = member.role === 'officer' ? (member.permissions ?? PERMISSIONS) : [];
  const can = (p: Permission) => perms.includes(p);
  /** Same rule as the server (Positions.canEventCategory): Gladiator Dash and Blitz need gd; typeless meetings need events_all. */
  const canEventCategory = (category: string | null | undefined) => {
    if (can('events_all')) return true;
    if (!category) return false;
    if (category === 'Gladiator Dash' || category === 'Sponsorship Blitz') return can('gd');
    return perms.includes('events_' + category.toLowerCase());
  };
  /** Same rule as the server (Positions.canDecideArea): decides requests and absences in this area. */
  const canDecideArea = (category: string | null | undefined) => {
    if (can('requests_all')) return true;
    if (!category) return false;
    if (category === 'Gladiator Dash' || category === 'Sponsorship Blitz') return can('gd');
    return perms.includes('requests_' + category.toLowerCase());
  };
  return {
    can,
    canEventCategory,
    canDecideArea,
    /** Reviews Gladiator Dash requests (server: MemberAccess.gd): the gd switch, or the GD Marketing or Logistics role. */
    canReviewGd: can('gd') || (member.responsibilities ?? []).some((r) => r === 'gd_marketing' || r === 'gd_logistics'),
    /** Reviews reimbursements and sees payout details (server: MemberAccess.finance). */
    canFinance: can('finance'),
    /** Any events switch: may create some events. */
    canRunEvents: perms.some((p) => p.startsWith('events_')),
    canEvent: (e: {kind?: string; category: string | null}) =>
      can('events_all') || (e.kind === 'CALENDAR' ? perms.some((p) => p.startsWith('events_')) : canEventCategory(e.category)),
    canDecide: (category: string | null | undefined) => can('requests_all') || (!!category && perms.includes('requests_' + category.toLowerCase())),
  };
}
export type PermissionChecks = ReturnType<typeof permissionChecks>;
export type Semester = {id: string; name: string; starts_on?: string | null; ends_on?: string | null; academic_year?: string | null; closed?: boolean};

/** Who is signed in and which semester they are looking at. Provided once by the app shell. */
export type Session = {
  member: Member;
  isOfficer: boolean;
  /** Admin-only tools: positions, officer access, settings, closing semesters, audit history. */
  canAdmin: boolean;
  /** What this member's positions allow; see permissionChecks. */
  perms: PermissionChecks;
  semesters: Semester[];
  /** Selected semester id, or '' when no semester exists yet. */
  semester: string;
  semesterName: string | undefined;
  /** A closed semester is read-only: its points, events and Gladiator Dash can be viewed but not changed. */
  semesterClosed: boolean;
  setSemester: (id: string) => void;
  /** Re-reads the semester list (after an officer creates one or changes dates). */
  reloadSemesters: () => Promise<void>;
  signOut: () => Promise<void>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside the signed-in app shell.');
  return session;
}
