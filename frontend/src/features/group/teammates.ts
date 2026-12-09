import {useCallback, useState} from 'react';
import type {GroupMember} from '@/features/group/api';

/* The teammate strip (T31): who's in it, what each face is called, and the "something new" dot. */

/** Everyone in your group but you, alphabetical by the name people see (D14: an order that ranks no one). */
export function teammates(members: GroupMember[], me: string): GroupMember[] {
  return members.filter((m) => m.id !== me).sort((a, b) => a.display_name.localeCompare(b.display_name, undefined, {sensitivity: 'base'}) || a.id.localeCompare(b.id));
}

/** First names under the faces; two teammates who share one get their last initial too ("Ben H.", "Ben K."). */
export function stripNames(members: GroupMember[]): Map<string, string> {
  const first = (m: GroupMember) => m.display_name.trim().split(/\s+/)[0];
  const counts = new Map<string, number>();
  for (const m of members) counts.set(first(m).toLowerCase(), (counts.get(first(m).toLowerCase()) ?? 0) + 1);
  return new Map(
    members.map((m) => {
      const words = m.display_name.trim().split(/\s+/);
      const shared = (counts.get(first(m).toLowerCase()) ?? 0) > 1 && words.length > 1;
      return [m.id, shared ? `${words[0]} ${words[words.length - 1][0]}.` : words[0]];
    }),
  );
}

/** Before you've ever opened someone's week, only the last 7 days count as new: a first look isn't a row of dots. */
export const FIRST_LOOK_MS = 7 * 86_400_000;

/** Whether a teammate has goal news you haven't seen: something after the last time you opened their week. */
export function hasNews(lastActivity: string | null | undefined, lastOpened: number | undefined, now = Date.now()): boolean {
  const at = lastActivity ? Date.parse(lastActivity) : NaN;
  if (Number.isNaN(at)) return false;
  return at > (lastOpened ?? now - FIRST_LOOK_MS);
}

/** Where "last opened" lives: on this device only, never on the server. The dot is a nicety, not a record. */
export const SEEN_KEY = 'teammates-seen';

type Seen = Record<string, number>;

function readSeen(): Seen {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, at]) => typeof at === 'number')) as Seen;
  } catch {
    return {};
  }
}

/**
 * When you last opened each teammate's week. `markSeen` keeps the newest news you've seen: their latest activity's
 * time, from the server's clock, so a phone with the wrong time still clears the dot.
 */
export function useTeammatesSeen(): {seen: Seen; markSeen: (member: string, activity: string | null | undefined) => void} {
  const [seen, setSeen] = useState<Seen>(readSeen);
  const markSeen = useCallback((member: string, activity: string | null | undefined) => {
    const at = activity ? Date.parse(activity) : NaN;
    if (Number.isNaN(at)) return;
    setSeen((before) => {
      if ((before[member] ?? -Infinity) >= at) return before;
      const next = {...readSeen(), ...before, [member]: at};
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        /* private mode: remembered for this visit only */
      }
      return next;
    });
  }, []);
  return {seen, markSeen};
}
