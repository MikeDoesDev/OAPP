import {useSession} from '@/app/session';
import {useState} from 'react';
import {CalendarPlus, ListChecks, Plus} from 'lucide-react';
import {useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState, SkeletonRows, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {BulkTypeSheet} from '@/features/officer/BulkTypeSheet';
import {CreateEventSheet} from '@/features/officer/CreateEventSheet';
import {officerPaths, qrFileName, type EventRow} from '@/features/officer/api';
import {checkInTier, LiveStatus} from '@/features/officer/shared';
import {shortDate, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

type Filter = 'all' | 'current' | 'past' | 'points' | 'calendar';

/** Where an event is in its life, from the officer's side. */
export function eventPhase(e: EventRow, now = new Date()): {label: string; tone: Tone} {
  if (e.kind === 'CALENDAR') {
    if (new Date(e.opens_at) > now) return {label: 'Upcoming', tone: 'brand'};
    return new Date(e.closes_at) > now ? {label: 'Happening', tone: 'info'} : {label: 'Ended', tone: 'neutral'};
  }
  if (e.closed) return {label: 'Closed', tone: 'neutral'};
  if (new Date(e.closes_at) <= now) return {label: 'Window ended', tone: 'neutral'};
  if (new Date(e.opens_at) > now) return {label: 'Upcoming', tone: 'brand'};
  return {label: 'Open', tone: 'info'};
}

/**
 * Officer event list: create an event with its QR code, search, open live attendance, and Edit events (select many by
 * search, then set their type and points in one go).
 */
export function EventManager({semester}: {semester: string}) {
  const {perms} = useSession();
  const live = useLiveQuery<EventRow[]>(officerPaths.events(semester), (rows) => checkInTier(Array.isArray(rows) ? rows : []));
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [created, setCreated] = useState<{id: string; token: string; title: string} | null>(null);
  const [copied, setCopied] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const now = new Date();
  const isPast = (e: EventRow) => e.closed || new Date(e.closes_at) <= now;
  const all = Array.isArray(live.data) ? live.data : [];
  const rows = all
    .filter((e) => e.title.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((e) =>
      filter === 'all' ? true
      : filter === 'points' ? e.kind !== 'CALENDAR'
      : filter === 'calendar' ? e.kind === 'CALENDAR'
      : filter === 'past' ? isPast(e) : !isPast(e));
  // Selections survive a new search, so officers can gather events from several searches.
  const shownEditable = rows.filter((e) => perms.canEvent(e));
  const allShownSelected = shownEditable.length > 0 && shownEditable.every((e) => selected.has(e.id));
  function selectShown(on: boolean) {
    setSelected((s) => {
      const next = new Set(s);
      shownEditable.forEach((e) => (on ? next.add(e.id) : next.delete(e.id)));
      return next;
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.origin + '/check-in/' + created!.token);
      setCopied(true);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy. Download the QR code instead.');
    }
  }

  return (
    <>
      <div className="section-heading">
        <h2>Events</h2>
        {perms.canRunEvents && (
          <div className="button-row">
            {selecting ? (
              <Button variant="secondary" onClick={stopSelecting}>
                Cancel
              </Button>
            ) : (
              all.length > 0 && (
                <Button variant="secondary" onClick={() => setSelecting(true)}>
                  <ListChecks size={18} aria-hidden="true" />
                  Edit events
                </Button>
              )
            )}
            {!selecting && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden="true" />
                Create event
              </Button>
            )}
          </div>
        )}
      </div>

      {created && (
        <section className="panel qr-panel" aria-labelledby="event-ready">
          <div>
            <h2 id="event-ready">Your event is ready</h2>
            <p className="muted">Show this QR code at the event. You can get the link and code again any time from the event's page.</p>
            <div className="button-row">
              <Button variant="secondary" onClick={() => void copyLink()}>
                {copied ? 'Link copied' : 'Copy check-in link'}
              </Button>
              <Button variant="secondary" asChild>
                <a href={officerPaths.qr(created.id)} download={qrFileName(created.title)}>
                  Download QR code
                </a>
              </Button>
              <Button asChild>
                <Link to={'/officer/events/' + created.id}>View live attendance</Link>
              </Button>
            </div>
          </div>
          <img src={officerPaths.qr(created.id)} width={180} height={180} alt="Event check-in QR code" />
        </section>
      )}

      <section className="panel">
        <div className="filter-row">
          <label>
            Search events
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Event name, e.g. Still Creek" />
          </label>
          <label>
            Show events
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="all">All events</option>
              <option value="current">Upcoming / open</option>
              <option value="past">Past / closed</option>
              <option value="points">Points events</option>
              <option value="calendar">Calendar only (no points)</option>
            </select>
          </label>
        </div>
        <LiveStatus {...live} />
        {!live.data && !live.error && <SkeletonRows count={3} label="Loading events" />}
        {live.data && all.length === 0 && (
          <EmptyState
            icon={CalendarPlus}
            title="No events this semester yet"
            action={
              perms.canRunEvents && <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden="true" />
                Create the first event
              </Button>
            }
          >
            Each event gets its own QR code. Members scan it during the check-in window to earn the points.
          </EmptyState>
        )}
        {selecting && live.data && all.length > 0 && (
          <label className="checkbox-label select-all">
            <input type="checkbox" checked={allShownSelected} disabled={shownEditable.length === 0} onChange={(e) => selectShown(e.target.checked)} />
            Select all shown ({shownEditable.length})
          </label>
        )}
        {live.data && all.length > 0 && (
          <DataTable
            label="Events"
            rows={rows}
            rowKey={(e) => e.id}
            empty={<p className="muted">No events match this filter.</p>}
            columns={[
              ...(selecting
                ? [
                    {
                      header: 'Select',
                      cell: (e: EventRow) =>
                        perms.canEvent(e) ? (
                          <label className="row-check">
                            <input type="checkbox" aria-label={'Select ' + e.title} checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                          </label>
                        ) : (
                          <span className="muted small">Locked</span>
                        ),
                    },
                  ]
                : []),
              {
                header: 'Event',
                primary: true,
                cell: (e) => (
                  <>
                    <strong>{e.title}</strong>
                    {e.password_required && <div className="small muted">Password protected</div>}
                  </>
                ),
              },
              {header: 'When', cell: (e) => `${shortDate(e.opens_at)}, ${timeOnly(e.opens_at)}`},
              {header: 'Type', cell: (e) => (e.kind === 'CALENDAR' ? 'Calendar only' : (e.category ?? 'None'))},
              {header: 'Points', numeric: true, cell: (e) => (e.kind === 'CALENDAR' ? '–' : e.points)},
              {header: 'Attendees', numeric: true, cell: (e) => (e.kind === 'CALENDAR' ? '–' : (e.attendee_count ?? 0))},
              {
                header: 'Status',
                cell: (e) => (
                  <span className="badge-pair">
                    <Badge tone={eventPhase(e, now).tone}>{eventPhase(e, now).label}</Badge>
                    {e.mandatory && <Badge>Mandatory</Badge>}
                    {e.restricted && <Badge>Restricted</Badge>}
                  </span>
                ),
              },
              {
                header: 'Actions',
                actions: true,
                cell: (e) => (
                  <Button variant="secondary" asChild>
                    <Link to={'/officer/events/' + e.id}>{e.kind === 'CALENDAR' ? 'Open' : 'View attendance'}</Link>
                  </Button>
                ),
              },
            ]}
          />
        )}
      </section>

      {selecting && selected.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="Selected events">
          <span aria-live="polite">{selected.size} selected</span>
          <Button onClick={() => setBulkOpen(true)}>Edit events</Button>
        </div>
      )}
      {bulkOpen && (
        <BulkTypeSheet
          ids={[...selected]}
          checkedIn={all.filter((e) => selected.has(e.id) && (e.attendee_count ?? 0) > 0).length}
          onClose={() => setBulkOpen(false)}
          onSaved={() => {
            setBulkOpen(false);
            stopSelecting();
            live.refresh();
          }}
        />
      )}

      {creating && (
        <CreateEventSheet
          semester={semester}
          onClose={() => setCreating(false)}
          onCreated={(result, restricted, requirementError) => {
            setCreated(result);
            setCopied(false);
            setCreating(false);
            if (requirementError) toast.error(`Event created, but its point requirement wasn't saved: ${requirementError} Set it from the event's page.`);
            else toast.success(restricted ? 'Event created with a point requirement' : 'Event created');
            live.refresh();
          }}
        />
      )}
    </>
  );
}
