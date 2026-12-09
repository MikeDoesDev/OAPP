import type {GdStatus} from '@/features/progress/api';

/**
 * The three Gladiator Dash tracks on the scoreboard, drawn from the server's numbers (decision 2 on the officer sheet
 * can change them): one dot per required call, one long bar for the Sponsorship Blitz, one dot per required activity.
 */
export type GdTrack = {key: 'calls' | 'blitz' | 'activities'; label: string; done: number; required: number};

/** Above this many dots a track becomes a plain bar, so it still fits a narrow phone. */
export const MAX_DOTS = 12;

export function gdTracks(gd: GdStatus): GdTrack[] {
  const tracks: GdTrack[] = [
    {key: 'calls', label: 'Calls', done: gd.calls, required: gd.callsRequired},
    {key: 'blitz', label: 'Blitz', done: gd.blitz ? 1 : 0, required: 1},
    {key: 'activities', label: 'Activities', done: gd.activitiesDone, required: gd.activitiesRequired},
  ];
  // A part the officers set to zero is not required, so it is not drawn.
  return tracks.filter((t) => t.required > 0);
}

/** Which dots are filled, left to right: one per required item, never more filled than required. */
export function trackDots(track: GdTrack): boolean[] {
  const filled = Math.max(0, Math.min(track.done, track.required));
  return Array.from({length: track.required}, (_, i) => i < filled);
}

/** What a screen reader hears for the row: "Gladiator Dash: calls 3 of 5, Sponsorship Blitz done, activities 1 of 3". */
export function gdSummary(gd: GdStatus): string {
  const parts = gdTracks(gd).map((t) =>
    t.key === 'blitz' ? `Sponsorship Blitz ${t.done ? 'done' : 'not done yet'}` : `${t.label.toLowerCase()} ${Math.min(t.done, t.required)} of ${t.required}`,
  );
  return `Gladiator Dash: ${parts.join(', ')}`;
}
