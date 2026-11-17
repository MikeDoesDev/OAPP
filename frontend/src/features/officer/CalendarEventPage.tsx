import {useState, type FormEvent} from 'react';
import {CalendarDays, MapPin, Pencil, Star} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Badge, Field, PageHeader} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {setEventDetails, type EventRow} from '@/features/officer/api';
import {RequirementPanel} from '@/features/officer/RequirementPanel';
import {api} from '@/lib/api';
import {formatTime, longDay, timeOnly} from '@/lib/format';

/**
 * Officer page for a calendar-only event (e.g. one imported from the One Army Google Calendar). It has no check-in,
 * QR or attendance. Officers can edit its place, give it a point requirement, or make it a points event.
 */
export function CalendarEventPage({event, onChanged}: {event: EventRow; onChanged: () => void}) {
  const [panel, setPanel] = useState<'points' | 'location' | null>(null);
  const when = event.all_day ? `${longDay(event.opens_at)} · all day` : `${formatTime(event.opens_at)} – ${timeOnly(event.closes_at)}`;

  return (
    <>
      <PageHeader
        title={event.title}
        back={{to: '/officer/events', label: 'Events'}}
        description="On the calendar only: members see it, but it has no check-in or points."
        actions={
          <Button onClick={() => setPanel('points')}>
            <Star size={17} aria-hidden="true" />
            Make it a points event
          </Button>
        }
      />
      <section className="panel" aria-label="Event summary">
        <ul className="fact-list">
          <li>
            <CalendarDays size={17} aria-hidden="true" />
            <span>
              <strong>{when}</strong>
            </span>
          </li>
          <li>
            <MapPin size={17} aria-hidden="true" />
            <span>
              <strong>{event.location ?? 'No place set'}</strong>
            </span>
          </li>
        </ul>
        <p className="event-tags">
          <Badge>Calendar only</Badge>
          {event.restricted && <Badge>Restricted</Badge>}
        </p>
        <div className="button-row">
          <Button variant="outline" onClick={() => setPanel('location')}>
            <Pencil size={16} aria-hidden="true" />
            Edit place
          </Button>
        </div>
      </section>

      <RequirementPanel key={event.id} event={event} />

      {panel === 'points' && (
        <MakePointsSheet
          event={event}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            onChanged();
          }}
        />
      )}
      {panel === 'location' && (
        <LocationSheet
          event={event}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}

function MakePointsSheet({event, onClose, onSaved}: {event: EventRow; onClose: () => void; onSaved: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/officer/events/${event.id}/make-points`, {
        category: String(f.get('category')),
        points: Number(f.get('points')),
        mandatory: f.get('mandatory') === 'on',
      });
      toast.success('Now a points event');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Make it a points event"
      description={`Members earn the points by scanning the QR code during ${event.all_day ? 'the day' : 'the event'}. The check-in window is the event's time; you can change the password and late time afterward.`}
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="Category">
          <select name="category" defaultValue="Service">
            <option>Service</option>
            <option>Brotherhood</option>
            <option>Leadership</option>
          </select>
        </Field>
        <Field label="Points">
          <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" name="mandatory" />
          <span>
            Mandatory event
            <span className="small muted check-hint">Members who don't check in see it as missed.</span>
          </span>
        </label>
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Saving…' : 'Make it a points event'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function LocationSheet({event, onClose, onSaved}: {event: EventRow; onClose: () => void; onSaved: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await setEventDetails(event.id, {mandatory: false, location: String(new FormData(e.currentTarget).get('location') ?? '').trim() || null});
      toast.success('Place saved');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} title="Edit place">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Place" optional error={error}>
          <input name="location" maxLength={120} defaultValue={event.location ?? ''} />
        </Field>
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Save place</Button>
        </footer>
      </form>
    </Sheet>
  );
}
