import {useState, type FormEvent} from 'react';
import {Plus} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {LiveStatus} from '@/features/officer/shared';
import type {EventRow} from '@/features/officer/types';
import {api} from '@/lib/api';
import {Link} from '@/lib/router';
import {LIVE, useLiveQuery} from '@/lib/useLiveQuery';

/** Officer event list: create an event with its QR code, search, and open live attendance. */
export function EventManager({semester}: {semester: string}) {
  const live = useLiveQuery<EventRow[]>('/api/officer/events?semesterId=' + semester, LIVE);
  const [show, setShow] = useState(false),
    [protect, setProtect] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [created, setCreated] = useState<{id: string; token: string} | null>(null),
    [copied, setCopied] = useState(false);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await api.post<{id: string; token: string}>('/api/officer/events', {
        title: f.get('title'),
        semesterId: semester,
        category: f.get('category'),
        points: Number(f.get('points')),
        opensAt: new Date(String(f.get('opensAt'))).toISOString(),
        closesAt: new Date(String(f.get('closesAt'))).toISOString(),
        password: protect ? String(f.get('password')) : null,
        mandatory: f.get('mandatory') === 'on',
        location: String(f.get('location') ?? '').trim() || null,
      });
      setCreated(result);
      setCopied(false);
      setShow(false);
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const rows = (live.data ?? [])
    .filter((e) => e.title.toLowerCase().includes(search.toLowerCase()))
    .filter(
      (e) =>
        filter === 'all' ||
        (filter === 'past' ? e.closed || new Date(e.closes_at) <= new Date() : !e.closed && new Date(e.closes_at) > new Date()),
    );
  return (
    <>
      <div className="section-heading">
        <h2>Events</h2>
        <Button onClick={() => setShow(!show)}>
          <Plus size={18} />
          {show ? 'Hide form' : 'Create event'}
        </Button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {show && (
        <section className="panel">
          <h2>Create an event</h2>
          <form className="event-form" onSubmit={create}>
            <label className="wide">
              Event name
              <input name="title" required maxLength={160} />
            </label>
            <label>
              Category
              <select name="category">
                <option>Service</option>
                <option>Brotherhood</option>
                <option>Leadership</option>
              </select>
            </label>
            <label>
              Points
              <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
            </label>
            <label>
              Check-in opens
              <input name="opensAt" type="datetime-local" required />
            </label>
            <label>
              Check-in closes
              <input name="closesAt" type="datetime-local" required />
            </label>
            <label>
              Location (optional)
              <input name="location" maxLength={120} placeholder="e.g. Rudder Plaza" />
            </label>
            <label className="checkbox-label">
              <input type="checkbox" name="mandatory" />
              Mandatory event<span className="small muted">Members who don't attend see it as missed.</span>
            </label>
            <label className="wide checkbox-label">
              <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} />
              Require check-in password
            </label>
            {protect && (
              <label className="wide">
                Event password
                <input name="password" type="password" minLength={4} maxLength={72} autoComplete="new-password" required />
                <span className="muted small">Announce this at the event. It will not be included in the QR code.</span>
              </label>
            )}
            <p className="muted small wide">Enter times in your device’s local timezone. Saved times display in Central Time.</p>
            <Button disabled={busy}>{busy ? 'Creating event…' : 'Create event and QR'}</Button>
          </form>
        </section>
      )}
      {created && (
        <section className="panel qr-panel">
          <div>
            <h2>Your event is ready</h2>
            <p>You can retrieve a reusable link and QR later from View attendance.</p>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.origin + '/check-in/' + created.token);
                  setCopied(true);
                } catch {
                  setError('Could not copy. Download the QR instead.');
                }
              }}
            >
              {copied ? 'Link copied' : 'Copy check-in link'}
            </Button>{' '}
            <a href={'/api/officer/qr/' + created.token} download="event-check-in.png">
              Download QR code
            </a>
            <p>
              <Button variant="ghost" asChild>
                <Link to={'/officer/events/' + created.id}>View live attendance</Link>
              </Button>
            </p>
          </div>
          <img src={'/api/officer/qr/' + created.token} width={180} height={180} alt="Event check-in QR code" />
        </section>
      )}
      <section className="panel">
        <label className="filter-label">
          Search events
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Event name" />
        </label>
        <label className="filter-label">
          Show events
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All events</option>
            <option value="current">Upcoming / open</option>
            <option value="past">Past / closed</option>
          </select>
        </label>
        <LiveStatus {...live} />
        {live.data && rows.length === 0 ? (
          <p className="muted">No events match this filter.</p>
        ) : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Category</th>
                  <th>Points</th>
                  <th>Attendees</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <strong>{e.title}</strong>
                      {e.password_required && <div className="small muted">Password protected</div>}
                    </td>
                    <td>{e.category}</td>
                    <td>{e.points}</td>
                    <td>{e.attendee_count}</td>
                    <td>
                      {e.closed
                        ? 'Closed'
                        : new Date(e.closes_at) <= new Date()
                          ? 'Window ended'
                          : new Date(e.opens_at) > new Date()
                            ? 'Upcoming'
                            : 'Open'}
                    </td>
                    <td>
                      <Button variant="outline" asChild>
                        <Link to={'/officer/events/' + e.id}>View attendance</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
