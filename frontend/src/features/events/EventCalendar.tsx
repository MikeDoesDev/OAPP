import {useMemo, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {MemberEvent} from '@/features/events/api';
import {EventList} from '@/features/events/EventList';
import {calendarDay, dayKey, todayCentral} from '@/lib/format';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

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

/** Month grid of the semester's events. Pick a day to list its events underneath. Days are Central Time. */
export function EventCalendar({events, onChange}: {events: MemberEvent[]; onChange: () => void}) {
  const today = todayCentral();
  const byDay = useMemo(() => {
    const map = new Map<string, MemberEvent[]>();
    for (const e of events) map.set(dayKey(e.opens_at), [...(map.get(dayKey(e.opens_at)) ?? []), e]);
    return map;
  }, [events]);

  const [cursor, setCursor] = useState(() => ({year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1}));
  const [selected, setSelected] = useState(today);

  const first = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const blanks = first.getDay();
  const title = first.toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
  const selectedEvents = byDay.get(selected) ?? [];
  const monthHasEvents = Array.from({length: daysInMonth}, (_, i) => keyOf(cursor.year, cursor.month, i + 1)).some((k) => byDay.has(k));

  function move(delta: number) {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({year: next.getFullYear(), month: next.getMonth()});
  }

  function goToday() {
    setCursor({year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1});
    setSelected(today);
  }

  return (
    <section className="panel calendar" aria-labelledby="calendar-title">
      <div className="calendar-head">
        <h2 id="calendar-title" aria-live="polite">
          {title}
        </h2>
        <div className="calendar-nav">
          <Button variant="outline" onClick={goToday}>
            Today
          </Button>
          <Button variant="outline" className="icon-button" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button variant="outline" className="icon-button" aria-label="Next month" onClick={() => move(1)}>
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
          // The button's name is read from its content: "Thursday, November 19, 2 events: Firesides +1".
          return (
            <button
              key={key}
              type="button"
              className={'calendar-day' + (key === today ? ' today' : '') + (key === selected ? ' selected' : '') + (list.length ? ' has-events' : '')}
              aria-pressed={key === selected}
              onClick={() => setSelected(key)}
            >
              <span className="sr-only">{calendarDay(key, {weekday: 'long', month: 'long'})} </span>
              <span className="calendar-date">{i + 1}</span>
              <span className="sr-only">{list.length === 0 ? ', no events' : `, ${list.length} ${list.length === 1 ? 'event' : 'events'}: `}</span>
              {list.length > 0 && (
                <span className="calendar-marks">
                  <span className={'calendar-dot dot-' + dayTone(list)} aria-hidden="true" />
                  <span className="calendar-first">{list[0].title}</span>
                  {list.length > 1 && <span className="calendar-more">+{list.length - 1}</span>}
                </span>
              )}
            </button>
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
        <h3 className="event-day-heading">{calendarDay(selected, {weekday: 'long', month: 'long', day: 'numeric'})}</h3>
        {selectedEvents.length === 0 ? (
          <p className="muted">{monthHasEvents ? 'No events on this day. Days with a dot have events.' : 'No events this month.'}</p>
        ) : (
          <EventList events={selectedEvents} onChange={onChange} />
        )}
      </div>
    </section>
  );
}
