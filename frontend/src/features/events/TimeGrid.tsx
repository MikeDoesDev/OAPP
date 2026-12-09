import {useMemo, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {MemberEvent} from '@/features/events/api';
import {eventDays} from '@/features/events/EventCalendar';
import {eventEnd, eventStart} from '@/features/events/status';
import {ZONE, addDays, calendarDay, dayKey, timeOnly, todayCentral} from '@/lib/format';
import {Link} from '@/lib/router';

export type GridMode = 'day' | '3day' | 'week';
const SPAN: Record<GridMode, number> = {day: 1, '3day': 3, week: 7};
/** Pixels per hour. Tall enough for a title on a phone. */
const HOUR = 48;
const DEFAULT_FROM = 8;
const DEFAULT_TO = 22;

/** Minutes since midnight, Central Time, for a timestamp. */
export function centralMinutes(iso: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** The Sunday on or before a calendar day (US weeks, like the month grid). */
function sundayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return addDays(day, -new Date(y, m - 1, d).getDay());
}

function daysFor(mode: GridMode, anchor: string): string[] {
  const first = mode === 'week' ? sundayOf(anchor) : anchor;
  return Array.from({length: SPAN[mode]}, (_, i) => addDays(first, i));
}

/** An event shorter than a day that starts on this day, with its place in the grid. */
type Placed = {event: MemberEvent; start: number; end: number; lane: number};

/** Side-by-side lanes for overlapping events on one day. */
function place(events: MemberEvent[]): {items: Placed[]; lanes: number} {
  const sorted = events
    .map((event) => {
      const start = centralMinutes(eventStart(event));
      const span = (new Date(eventEnd(event)).getTime() - new Date(eventStart(event)).getTime()) / 60000;
      return {event, start, end: Math.min(24 * 60, start + Math.max(20, span)), lane: 0};
    })
    .sort((a, b) => a.start - b.start || a.event.title.localeCompare(b.event.title));
  const laneEnds: number[] = [];
  for (const item of sorted) {
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.end;
    item.lane = lane;
  }
  return {items: sorted, lanes: Math.max(1, laneEnds.length)};
}

const isTimed = (e: MemberEvent) => !e.all_day && eventDays(e).length === 1;

/**
 * Day, 3-day and week views (docs/mobile-ux-plan.md item 3), like Google Calendar's: hours down the side, events as
 * blocks that open the event, all-day and multi-day events in a row at the top, and a line at the current time.
 * Swipe left or right (or use the arrows) to move. The chosen day is in the address (?day=), so Back keeps it.
 */
export function TimeGrid({events, mode, anchor, onAnchor, onDay}: {
  events: MemberEvent[];
  mode: GridMode;
  anchor: string;
  onAnchor: (day: string) => void;
  /** A day heading was tapped: show just that day. */
  onDay: (day: string) => void;
}) {
  const today = todayCentral();
  const days = daysFor(mode, anchor);
  const touch = useRef<{x: number; y: number} | null>(null);
  const [now] = useState(() => centralMinutes(new Date().toISOString()));

  const byDay = useMemo(() => {
    const timed = new Map<string, MemberEvent[]>();
    const allDay = new Map<string, MemberEvent[]>();
    for (const e of events) {
      if (isTimed(e)) {
        const k = dayKey(eventStart(e));
        timed.set(k, [...(timed.get(k) ?? []), e]);
      } else for (const d of eventDays(e)) allDay.set(d, [...(allDay.get(d) ?? []), e]);
    }
    return {timed, allDay};
  }, [events]);

  // Hours shown: 8 AM to 10 PM, stretched to fit anything earlier or later in view.
  const inView = days.flatMap((d) => byDay.timed.get(d) ?? []);
  const from = Math.min(DEFAULT_FROM, ...inView.map((e) => Math.floor(centralMinutes(eventStart(e)) / 60)));
  const to = Math.max(DEFAULT_TO, ...inView.map((e) => Math.min(24, Math.ceil((centralMinutes(eventStart(e)) + 60) / 60))));
  const hours = Array.from({length: to - from}, (_, i) => from + i);
  const hasAllDay = days.some((d) => (byDay.allDay.get(d) ?? []).length > 0);

  const step = SPAN[mode];
  const move = (n: number) => onAnchor(addDays(anchor, n * step));
  const title =
    mode === 'day'
      ? calendarDay(days[0], {weekday: 'long', month: 'long', day: 'numeric'})
      : `${calendarDay(days[0], {month: 'short', day: 'numeric'})} – ${calendarDay(days[days.length - 1], {month: 'short', day: 'numeric', year: 'numeric'})}`;

  return (
    <section
      className={'panel time-grid mode-' + mode}
      aria-labelledby="grid-title"
      onTouchStart={(e) => (touch.current = {x: e.touches[0].clientX, y: e.touches[0].clientY})}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 60 && Math.abs(dy) < 40) move(dx < 0 ? 1 : -1);
      }}
    >
      <div className="calendar-head">
        <h2 id="grid-title" aria-live="polite">{title}</h2>
        <div className="calendar-nav">
          <Button variant="secondary" onClick={() => onAnchor(today)}>Today</Button>
          <Button variant="secondary" className="icon-button" aria-label={mode === 'day' ? 'Previous day' : mode === 'week' ? 'Previous week' : 'Previous 3 days'} onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button variant="secondary" className="icon-button" aria-label={mode === 'day' ? 'Next day' : mode === 'week' ? 'Next week' : 'Next 3 days'} onClick={() => move(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="tg" style={{['--tg-cols' as string]: days.length}}>
        {/* Day headings: tap one to see just that day. */}
        <div className="tg-corner" aria-hidden="true" />
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className={'tg-dayhead' + (d === today ? ' today' : '')}
            onClick={() => mode !== 'day' && onDay(d)}
          >
            {/* The name starts with what's on screen ("Sat 5"), then the full date for screen readers. */}
            <span className="tg-dow">{calendarDay(d, {weekday: 'short'})}</span>
            <span className="tg-date">{Number(d.slice(8))}</span>
            <span className="sr-only">, {calendarDay(d, {weekday: 'long', month: 'long', day: 'numeric'})}</span>
          </button>
        ))}

        {hasAllDay && (
          <>
            <div className="tg-allday-label muted small">All day</div>
            {days.map((d) => (
              <div key={d} className="tg-allday">
                {(byDay.allDay.get(d) ?? []).map((e) => (
                  <Link key={e.id} to={'/events/' + e.id} className={'tg-chip' + (e.kind === 'CALENDAR' ? ' calendar-only' : '')}>
                    {e.title}
                  </Link>
                ))}
              </div>
            ))}
          </>
        )}

        <div className="tg-hours" aria-hidden="true">
          {hours.map((h) => (
            <div key={h} className="tg-hour" style={{height: HOUR}}>
              {h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`}
            </div>
          ))}
        </div>
        {days.map((d) => {
          const {items, lanes} = place(byDay.timed.get(d) ?? []);
          return (
            <div key={d} className="tg-col" style={{height: hours.length * HOUR}} aria-label={calendarDay(d, {weekday: 'long', month: 'long', day: 'numeric'})} role="group">
              {hours.map((h) => <div key={h} className="tg-line" style={{top: (h - from) * HOUR}} aria-hidden="true" />)}
              {d === today && now >= from * 60 && now <= to * 60 && (
                <div className="tg-now" style={{top: ((now - from * 60) / 60) * HOUR}} aria-hidden="true" />
              )}
              {items.map(({event: e, start, end, lane}) => (
                <Link
                  key={e.id}
                  to={'/events/' + e.id}
                  className={'tg-event status-' + (e.status ?? '').toLowerCase() + (e.kind === 'CALENDAR' ? ' calendar-only' : '')}
                  style={{
                    top: ((start - from * 60) / 60) * HOUR,
                    height: Math.max(22, ((end - start) / 60) * HOUR - 2),
                    left: `calc(${(100 / lanes) * lane}% + 1px)`,
                    width: `calc(${100 / lanes}% - 2px)`,
                  }}
                >
                  <span className="tg-event-title">{e.title}</span>
                  <span className="tg-event-time">{timeOnly(eventStart(e))}</span>
                  <span className="sr-only">, until {timeOnly(eventEnd(e))}{e.status === 'CANCELLED' ? ', cancelled' : ''}</span>
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
