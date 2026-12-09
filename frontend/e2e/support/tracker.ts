/**
 * Goal tracker fixtures (T32): builds what GET /api/group/{semester}/tracker answers from a list of goals and their
 * logs, with the server's rules in short (GoalTracker.java): weeks Monday to Sunday, a quarter of the week's target is
 * "a lot", the week in progress and the week a goal was set in are never a miss.
 */

type Goal = {
  id: string; title: string; kind: string; unit?: string; visibility?: string; color?: string | null; emoji?: string | null;
  target: number | null; progress: number; due_on: string | null; completed_at: string | null; photo_count?: number; created_on?: string;
};

export type Logs = Record<string, Record<string, number>>;

export type TrackerOptions = {today?: string; startsOn?: string; endsOn?: string; mine?: boolean; member?: string; logs?: Logs};

const addDays = (day: string, n: number) => {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (day: string) => addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));

/** Logs on the given weekdays (0 Monday … 6 Sunday) of every week from `from` to `to`, skipping the weeks listed. */
export function weekly(from: string, to: string, weekdays: number[], amount = 1, skip: string[] = []): Record<string, number> {
  const out: Record<string, number> = {};
  for (let monday = mondayOf(from); monday <= to; monday = addDays(monday, 7)) {
    if (skip.includes(monday)) continue;
    for (const w of weekdays) {
      const day = addDays(monday, w);
      if (day >= from && day <= to) out[day] = amount;
    }
  }
  return out;
}

export function trackerFor(goals: Goal[], options: TrackerOptions = {}) {
  const {today = '2026-12-09', startsOn = '2026-08-24', endsOn = '2026-12-13', mine = true, member = 'm', logs = {}} = options;
  return {
    member, mine, startsOn, endsOn, today,
    goals: goals.map((g) => {
      const unit = g.unit ?? 'TIMES';
      const created = g.created_on ?? startsOn;
      const amounts = logs[g.id] ?? {};
      const weeks = [];
      if (g.kind !== 'DONE') {
        for (let monday = mondayOf(created > startsOn ? created : startsOn); monday <= today; monday = addDays(monday, 7)) {
          const logged = Object.entries(amounts).filter(([d]) => d >= monday && d <= addDays(monday, 6)).reduce((s, [, a]) => s + a, 0);
          const target = g.kind === 'HABIT' ? g.target : null;
          weeks.push({weekOf: monday, logged, target, kept: target ? logged >= target : logged > 0, inProgress: addDays(monday, 6) >= today, partWeek: created > monday});
        }
      }
      let streak = 0;
      for (const w of [...weeks].reverse()) {
        if (w.kept) streak++;
        else if (!w.inProgress && !w.partWeek) break;
      }
      const days: Record<string, {amount: number; shade: number}> = {};
      if (g.kind === 'DONE') {
        if (g.completed_at) days[g.completed_at.slice(0, 10)] = {amount: 1, shade: 2};
      } else {
        for (const [day, amount] of Object.entries(amounts)) {
          if (amount > 0) days[day] = {amount, shade: unit === 'TIMES' || !g.target || amount * 4 >= g.target ? 2 : 1};
        }
      }
      return {
        id: g.id, title: g.title, kind: g.kind, unit, visibility: g.visibility ?? 'GROUP', color: g.color ?? null, emoji: g.emoji ?? null,
        target: g.target, progress: g.progress, dueOn: g.due_on, createdOn: created, completedOn: g.completed_at?.slice(0, 10) ?? null,
        photoCount: g.photo_count ?? 0, streak: g.kind === 'DONE' ? 0 : streak,
        ...(g.kind === 'HABIT' ? {weeksOnTarget: weeks.filter((w) => w.kept).length, weeksCounted: weeks.filter((w) => w.kept || (!w.inProgress && !w.partWeek)).length} : {}),
        weeks, days,
      };
    }),
  };
}
