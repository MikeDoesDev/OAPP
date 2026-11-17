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
};
export type Semester = {id: string; name: string; starts_on?: string | null; ends_on?: string | null; academic_year?: string | null; closed?: boolean};

/** Who is signed in and which semester they are looking at. Provided once by the app shell. */
export type Session = {
  member: Member;
  isOfficer: boolean;
  /** Admin-only tools: positions, officer access, settings, closing semesters, audit history. */
  canAdmin: boolean;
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
