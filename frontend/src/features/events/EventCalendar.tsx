import {useEffect, useMemo, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {Button} from '@/components/ui/button';
import type {MemberEvent} from '@/features/events/api';
import {EventList} from '@/features/events/EventList';
import {eventEnd, eventStart} from '@/features/events/status';
import {addDays, calendarDay, dayKey, timeOnly, todayCentral} from '@/lib/format';
import {Link, navigate} from '@/lib/router';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
const PHONE = '(max-width: 760px)';
/** How many event links a day cell shows on desktop before "+N more". */
const CHIPS = 2;

/** How a day's dot is colored: the most important thing that happened or is scheduled that day. */
function dayTone(events: MemberEvent[]): string {
  if (events.some((e) => e.status === 'OPEN' || e.status === 'HAPPENING')) return 'open';
  if (events.some((e) => e.status === 'MISSED')) return 'missed';
  if (events.some((e) => e.status === 'ATTENDED' || e.status === 'LATE')) return 'attended';
  if (events.some((e) => e.status === 'EXCUSED')) return 'excused';
  if (events.every((e) => e.status === 'CANCELLED')) return 'cancelled';
  if (events.every((e) => e.kind === 'CALENDAR')) return 'calendar';
  return 'upcoming';
}

/**
 * The Central-Time days an event covers. All-day entries end at midnight (exclusive), so the last day is the one
 * before. A timed event that runs past midnight but lasts under a day stays on the day it starts.
 */
export function eventDays(e: MemberEvent): string[] {
  const first = dayKey(eventStart(e));
  if (!first) return [];
  const end = new Date(eventEnd(e)).getTime();
  const start = new Date(eventStart(e)).getTime();
  if (!e.all_day && end - start < 24 * 3600 * 1000) return [first];
  const last = dayKey(new Date(end - 1).toISOString());
  const days = [first];
  for (let d = first; d < last && days.length < 62; ) days.push((d = addDays(d, 1)));
  return days;
}

/** Day, from "?day=2026-11-19", if it's a real date. */
function dayFromUrl(): string | null {
  const day = new URLSearchParams(window.location.search).get('day');
  return day && /^\d{4}-\d{2}-\d{2}$/.test(day) && calendarDay(day) ? day : null;
}

function usePhone(): boolean {
  const query = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE) : null;
  const [phone, setPhone] = useState(() => !!query?.matches);
  useEffect(() => {
    if (!query) return;
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [query]);
  return phone;
}

/**
 * Month grid of the semester's events, in Central Time.
 * Desktop: each day shows its first events as links (open the event directly) and "+N more" for the rest; the chosen
 * day's full list sits under the grid. Phone: tapping a day opens that day's list in a sheet. The chosen day is in the
 * address (?day=), so Back from an event, a refresh or a shared link returns to the same day.
 */
export function EventCalendar({events, onChange}: {events: MemberEvent[]; onChange: () => void}) {
  const today = todayCentral();
  const phone = usePhone();
  const byDay = useMemo(() => {
    const map = new Map<string, MemberEvent[]>();
    for (const e of events) for (const d of eventDays(e)) map.set(d, [...(map.get(d) ?? []), e]);
    for (const list of map.values()) list.sort((a, b) => eventStart(a).localeCompare(eventStart(b)) || a.title.localeCompare(b.title));
    return map;
  }, [events]);

  const [selected, setSelected] = useState(() => dayFromUrl() ?? today);
  const [cursor, setCursor] = useState(() => ({year: Number(selected.slice(0, 4)), month: Number(selected.slice(5, 7)) - 1}));
  const [sheetOpen, setSheetOpen] = useState(false);

  const first = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const blanks = first.getDay();
  const title = first.toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
  const selectedEvents = byDay.get(selected) ?? [];
  const monthHasEvents = Array.from({length: daysInMonth}, (_, i) => keyOf(cursor.year, cursor.month, i + 1)).some((k) => byDay.has(k));

  function choose(key: string, openSheet: boolean) {
    setSelected(key);
    navigate(window.location.pathname + '?day=' + key, {replace: true, keepScroll: true});
    if (openSheet && (byDay.get(key) ?? []).length > 0) setSheetOpen(true);
  }

  function move(delta: number) {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({year: next.getFullYear(), month: next.getMonth()});
  }

  function goToday() {
    setCursor({year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1});
    choose(today, false);
  }

  /** "Day 2 of 3" for an event that covers several days. */
  const note = (day: string) => (e: MemberEvent) => {
    const days = eventDays(e);
    return days.length > 1 ? `Day ${days.indexOf(day) + 1} of ${days.length}` : undefined;
  };
  const dayHeading = calendarDay(selected, {weekday: 'long', month: 'long', day: 'numeric'});

  return (
    <section className="panel calendar" aria-labelledby="calendar-title">
      <div className="calendar-head">
        <h2 id="calendar-title" aria-live="polite">
          {title}
        </h2>
        <div className="calendar-nav">
          <Button variant="secondary" onClick={goToday}>
            Today
          </Button>
          <Button variant="secondary" className="icon-button" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button variant="secondary" className="icon-button" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="calendar-grid" role="group" aria-label={title}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="calendar-weekday" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({length: blanks}, (_, i) => (
          <span key={'blank' + i} />
        ))}
        {Array.from({length: daysInMonth}, (_, i) => {
          const key = keyOf(cursor.year, cursor.month, i + 1);
          const list = byDay.get(key) ?? [];
          const extra = list.length - CHIPS;
          return (
            <div
              key={key}
              className={'calendar-day' + (key === today ? ' today' : '') + (key === selected ? ' selected' : '') + (list.length ? ' has-events' : '')}
            >
              {/* The button's name is read from its content: "Thursday, November 19, 2 events: Firesides +1". */}
              <button type="button" className="calendar-day-button" aria-pressed={key === selected} onClick={() => choose(key, phone)}>
                <span className="sr-only">{`${calendarDay(key, {weekday: 'long'})}, ${calendarDay(key, {month: 'long'})} `}</span>
                <span className="calendar-date">{i + 1}</span>
                <span className="sr-only">{list.length === 0 ? ', no events' : `, ${list.length} ${list.length === 1 ? 'event' : 'events'}: `}</span>
                {list.length > 0 && (
                  <span className="calendar-marks">
                    <span className={'calendar-dot dot-' + dayTone(list)} aria-hidden="true" />
                    <span className="calendar-first sr-only">{list[0].title}</span>
                    {list.length > 1 && <span className="calendar-count">+{list.length - 1}</span>}
                  </span>
                )}
              </button>
              {!phone && list.length > 0 && (
                <div className="calendar-chips">
                  {list.slice(0, CHIPS).map((e) => (
                    <Link
                      key={e.id}
                      to={'/events/' + e.id}
                      className={'calendar-chip' + (e.kind === 'CALENDAR' ? ' chip-calendar' : '') + (e.status === 'CANCELLED' ? ' chip-cancelled' : '')}
                      title={e.title}
                    >
                      {!e.all_day && <span className="chip-time">{timeOnly(eventStart(e)).replace(':00', '').replace(' ', '')}</span>}
                      <span className="chip-title">{e.title}</span>
                      {e.status === 'CANCELLED' && <span className="sr-only"> (cancelled)</span>}
                    </Link>
                  ))}
                  {extra > 0 && (
                    <button type="button" className="calendar-more" onClick={() => choose(key, false)}>
                      +{extra} more<span className="sr-only"> on {calendarDay(key, {month: 'long', day: 'numeric'})}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ul className="calendar-legend" aria-label="Legend">
        <li><span className="calendar-dot dot-upcoming" /> Upcoming</li>
        <li><span className="calendar-dot dot-open" /> Open now</li>
        <li><span className="calendar-dot dot-attended" /> Attended</li>
        <li><span className="calendar-dot dot-missed" /> Missed</li>
        <li><span className="calendar-dot dot-excused" /> Excused</li>
        <li><span className="calendar-dot dot-calendar" /> No points</li>
      </ul>

      <div className="calendar-selected" aria-live="polite">
        <h3 className="event-day-heading">{dayHeading}</h3>
        {selectedEvents.length === 0 ? (
          <p className="muted">{monthHasEvents ? 'No events on this day. Days with a dot have events.' : 'No events this month.'}</p>
        ) : (
          <EventList events={selectedEvents} onChange={onChange} note={note(selected)} />
        )}
      </div>

      {phone && (
        <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={dayHeading}
          description={`${selectedEvents.length} ${selectedEvents.length === 1 ? 'event' : 'events'}, in order`}>
          <EventList events={selectedEvents} onChange={onChange} note={note(selected)} />
        </Sheet>
      )}
    </section>
  );
}
