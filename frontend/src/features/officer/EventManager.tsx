import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {CalendarPlus, ListChecks, Plus} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Badge, DataTable, EmptyState, Field, SkeletonRows, type Tone} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {BulkTypeSheet} from '@/features/officer/BulkTypeSheet';
import {createEvent, officerPaths, qrFileName, shareEvent, type EventRow} from '@/features/officer/api';
import {readRequirement, RequirementFields, saveRequirement, type RequirementInput} from '@/features/officer/RequirementPanel';
import {LiveStatus} from '@/features/officer/shared';
import {shortDate, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';
import {LIVE, useLiveQuery} from '@/lib/useLiveQuery';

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
  const live = useLiveQuery<EventRow[]>(officerPaths.events(semester), LIVE);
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
              <Button variant="outline" onClick={stopSelecting}>
                Cancel
              </Button>
            ) : (
              all.length > 0 && (
                <Button variant="outline" onClick={() => setSelecting(true)}>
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
              <Button variant="outline" onClick={() => void copyLink()}>
                {copied ? 'Link copied' : 'Copy check-in link'}
              </Button>
              <Button variant="outline" asChild>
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
                  <Button variant="outline" asChild>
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

function CreateEventSheet({semester, onClose, onCreated}: {
  semester: string;
  onClose: () => void;
  /** requirementError is set when the event was created but its point requirement could not be saved. */
  onCreated: (result: {id: string; token: string; title: string}, restricted: boolean, requirementError: string | null) => void;
}) {
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t));
  /** A typeless (attendance-only) event, like a chapter meeting, is President/VP territory (events_all). */
  const allowNone = perms.canEventCategory(null);
  const [type, setType] = useState<string>(types[0] ?? '');
  const [protect, setProtect] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const [opensAt, setOpensAt] = useState('');
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [timeError, setTimeError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const opens = new Date(String(f.get('opensAt')));
    const closes = new Date(String(f.get('closesAt')));
    if (!(closes > opens)) {
      setTimeError('Check-in must close after it opens.');
      return;
    }
    const starts = separate ? new Date(String(f.get('startsAt'))) : null;
    const ends = separate ? new Date(String(f.get('endsAt'))) : null;
    if (starts && ends && !(ends > starts)) {
      setTimeError('The event has to end after it starts.');
      return;
    }
    setTimeError('');
    // Check the requirement before creating anything, so a mistake never leaves an event half set up.
    let requirement: RequirementInput | null = null;
    if (restrict) {
      const read = readRequirement(f, opensAt ? opensAt.slice(0, 10) : null);
      if (typeof read === 'string') {
        setError(read);
        return;
      }
      requirement = read;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createEvent({
          title: String(f.get('title')),
          semesterId: semester,
          category: type || null,
          points: isPointType(type) ? Number(f.get('points')) : 0,
          opensAt: opens.toISOString(),
          closesAt: closes.toISOString(),
          password: protect ? String(f.get('password')) : null,
          mandatory: f.get('mandatory') === 'on',
          location: String(f.get('location') ?? '').trim() || null,
          lateAfter: f.get('lateAfter') ? new Date(String(f.get('lateAfter'))).toISOString() : null,
          startsAt: starts ? starts.toISOString() : null,
          endsAt: ends ? ends.toISOString() : null,
        });
      let requirementError: string | null = null;
      if (requirement) {
        try {
          await saveRequirement(created.id, requirement);
        } catch (err) {
          requirementError = (err as Error).message;
        }
      }
      // Hand out the event's lasting link, the same one its page shows later. The one-time token from creation
      // still works, so it's the fallback if this lookup fails.
      const token = await shareEvent(created.id).then((s) => s.token, () => created.token);
      onCreated({id: created.id, token, title: String(f.get('title'))}, !!requirement, requirementError);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title="Create an event" description="Members check in by scanning the event's QR code during the check-in window.">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Event name" className="wide">
          <input name="title" required maxLength={160} />
        </Field>
        <Field label="Type" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz have none.">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {allowNone && <option value="">None (attendance only)</option>}
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) ? (
          <Field label="Points">
            <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
          </Field>
        ) : (
          <p className="muted small">No points. Check-ins still count toward attendance.</p>
        )}
        <Field label="Check-in opens">
          <input name="opensAt" type="datetime-local" required value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
        </Field>
        <Field label="Check-in closes" error={timeError}>
          <input name="closesAt" type="datetime-local" required />
        </Field>
        <Field label="Late after" optional hint="Members who check in after this time are labeled Late. Leave blank for no late cutoff.">
          <input name="lateAfter" type="datetime-local" />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} />
          The event itself runs at a different time than check-in
        </label>
        {separate && (
          <>
            <Field label="Event starts" hint="Shown on the calendar. Check-in can open up to a day before.">
              <input name="startsAt" type="datetime-local" required />
            </Field>
            <Field label="Event ends">
              <input name="endsAt" type="datetime-local" required />
            </Field>
          </>
        )}
        <p className="muted small wide">Enter times in your device’s local timezone. Saved times display in Central Time.</p>
        <Field label="Location" optional className="wide">
          <input name="location" maxLength={120} placeholder="e.g. Rudder Plaza" />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" name="mandatory" />
          <span>
            Mandatory event
            <span className="small muted check-hint">Members who don't attend see it as missed. Works with or without points.</span>
          </span>
        </label>
        <label className="checkbox-label wide">
          <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} />
          Require check-in password
        </label>
        {protect && (
          <Field label="Event password" className="wide" hint="Announce this at the event. It is not included in the QR code.">
            <input name="password" type="password" minLength={4} maxLength={72} autoComplete="new-password" required />
          </Field>
        )}
        <label className="checkbox-label wide">
          <input type="checkbox" checked={restrict} onChange={(e) => setRestrict(e.target.checked)} />
          <span>
            Limit to members who reach a point bar
            <span className="small muted check-hint">For events like Semi: members need a number of points by a date.</span>
          </span>
        </label>
        {restrict && (
          <fieldset className="wide requirement-fields">
            <legend>Point requirement</legend>
            <div className="form-grid">
              <RequirementFields eventDay={opensAt ? opensAt.slice(0, 10) : null} />
            </div>
          </fieldset>
        )}
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Creating event…' : 'Create event and QR'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
