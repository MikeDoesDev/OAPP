import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {editEvent, type EventRow} from '@/features/officer/api';
import {toLocalInput} from '@/features/officer/types';
import {addDays, centralMidnight, dayKey} from '@/lib/format';

/**
 * One form for everything about an event: name, time (or all day), place, its type (and points for Service,
 * Brotherhood and Leadership), mandatory, and late time. A type or Mandatory gives the event check-in; neither makes it
 * calendar-only. Used on calendar-only events ("Assign points" opens it with the first type chosen) and on check-in
 * events. Members who already checked in keep the points they got.
 */
export function EditEventSheet({
  event,
  checkIns,
  startWithPoints = false,
  onClose,
  onSaved,
}: {
  event: EventRow;
  checkIns: number;
  startWithPoints?: boolean;
  onClose: () => void;
  onSaved: (nowEarnsPoints: boolean) => void;
}) {
  const toast = useToast();
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t) || t === event.category);
  const wasPoints = event.kind !== 'CALENDAR';
  const [type, setType] = useState<string>(wasPoints ? (event.category ?? '') : startWithPoints ? (types[0] ?? '') : '');
  const [mandatory, setMandatory] = useState(!!event.mandatory);
  /** A mandatory meeting with no type is President/VP territory (events_all), like on the server. */
  const noTypeMandatoryBlocked = type === '' && !perms.canEventCategory(null);
  /** Has check-in: a type, or mandatory (spec decision 20: mandatory works with or without points). */
  const earns = type !== '' || (mandatory && !noTypeMandatoryBlocked);
  const mustKeepCheckIn = wasPoints && checkIns > 0;
  const [allDay, setAllDay] = useState(!!event.all_day);
  const [separate, setSeparate] = useState(!!event.starts_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstDay = dayKey(event.opens_at);
  const lastDay = dayKey(new Date(new Date(event.closes_at).getTime() - 1).toISOString());

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    let opensAt: string, closesAt: string;
    if (allDay) {
      const from = String(f.get('day'));
      const to = String(f.get('lastDay') || from);
      if (to < from) return setError('The last day can’t be before the first day.');
      opensAt = centralMidnight(from);
      closesAt = centralMidnight(addDays(to, 1));
    } else {
      opensAt = new Date(String(f.get('opensAt'))).toISOString();
      closesAt = new Date(String(f.get('closesAt'))).toISOString();
      if (closesAt <= opensAt) return setError('The end time must be after the start time.');
    }
    const split = earns && !allDay && separate;
    const startsAt = split ? new Date(String(f.get('startsAt'))).toISOString() : null;
    const endsAt = split ? new Date(String(f.get('endsAt'))).toISOString() : null;
    if (startsAt && endsAt && endsAt <= startsAt) return setError('The event has to end after it starts.');
    if (mustKeepCheckIn && !earns) return setError('Members have checked in, so keep a type or Mandatory. Close check-in to stop new ones.');
    setBusy(true);
    setError('');
    try {
      await editEvent(event.id, {
        title: String(f.get('title')).trim(),
        opensAt,
        closesAt,
        allDay,
        location: String(f.get('location') ?? '').trim() || null,
        earnsPoints: type !== '',
        category: type || null,
        points: isPointType(type) ? Number(f.get('points')) : null,
        mandatory: mandatory && !noTypeMandatoryBlocked,
        lateAfter: earns && !allDay && f.get('lateAfter') ? new Date(String(f.get('lateAfter'))).toISOString() : null,
        startsAt,
        endsAt,
      });
      toast.success(earns && !wasPoints ? 'Saved. It now has check-in: use Show link and QR.' : 'Event saved');
      onSaved(earns);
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
      title={startWithPoints && !wasPoints ? 'Assign points' : 'Edit event'}
      description={earns ? 'Members earn the points by scanning the QR code or opening the check-in link between the start and end time.' : 'On the calendar only: no check-in and no points.'}
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="Event name" className="wide">
          <input name="title" required maxLength={160} defaultValue={event.title} />
        </Field>
        <label className="checkbox-label wide">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          All day
        </label>
        {allDay ? (
          <>
            <Field label="Day">
              <input name="day" type="date" required defaultValue={firstDay} />
            </Field>
            <Field label="Last day" optional hint="For events that run several days.">
              <input name="lastDay" type="date" defaultValue={lastDay !== firstDay ? lastDay : ''} />
            </Field>
          </>
        ) : (
          <>
            <Field label={!earns ? 'Starts' : separate ? 'Check-in opens' : 'Starts (check-in opens)'}>
              <input name="opensAt" type="datetime-local" required defaultValue={toLocalInput(event.opens_at)} />
            </Field>
            <Field label={!earns ? 'Ends' : separate ? 'Check-in closes' : 'Ends (check-in closes)'}>
              <input name="closesAt" type="datetime-local" required defaultValue={toLocalInput(event.closes_at)} />
            </Field>
            {earns && (
              <label className="checkbox-label wide">
                <input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} />
                The event itself runs at a different time than check-in
              </label>
            )}
            {earns && separate && (
              <>
                <Field label="Event starts" hint="Shown on the calendar. Check-in can open up to a day before.">
                  <input name="startsAt" type="datetime-local" required defaultValue={toLocalInput(event.starts_at ?? event.opens_at)} />
                </Field>
                <Field label="Event ends">
                  <input name="endsAt" type="datetime-local" required defaultValue={toLocalInput(event.ends_at ?? event.closes_at)} />
                </Field>
              </>
            )}
            <p className="muted small wide">Enter times in your device’s local timezone. Saved times display in Central Time.</p>
          </>
        )}
        <Field label="Place" optional className="wide">
          <input name="location" maxLength={120} defaultValue={event.location ?? ''} placeholder="e.g. Rudder 301" />
        </Field>

        <Field label="Type" className="wide" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz count toward Gladiator Dash, with no points.">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">None</option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) && (
          <Field label="Points">
            <input name="points" type="number" min={0} max={1000} step={1} required defaultValue={wasPoints && event.points ? event.points : 1} />
          </Field>
        )}
        <label className="checkbox-label wide">
          <input type="checkbox" checked={mandatory && !noTypeMandatoryBlocked} disabled={noTypeMandatoryBlocked} onChange={(e) => setMandatory(e.target.checked)} />
          <span>
            Mandatory event
            <span className="small muted check-hint">
              {noTypeMandatoryBlocked
                ? 'Choose a type to make it mandatory. Meetings with no type are run by the President and VP.'
                : "Members who don't check in see it as missed. Works with or without points."}
            </span>
          </span>
        </label>
        {earns && !allDay && (
          <Field label="Late after" optional className="wide" hint="Check-ins after this time are labeled Late. Leave blank for no late cutoff.">
            <input name="lateAfter" type="datetime-local" defaultValue={toLocalInput(event.late_after)} />
          </Field>
        )}
        {!earns && (
          <p className="muted small wide">
            {mustKeepCheckIn
              ? 'Members have checked in, so this event keeps its check-in: choose a type or Mandatory. Close check-in to stop new ones.'
              : 'With no type and not mandatory, it’s on the calendar only: no check-in and no points.'}
          </p>
        )}
        {checkIns > 0 && (
          <p className="muted small wide">
            {checkIns} {checkIns === 1 ? 'member has' : 'members have'} already checked in. They keep what they got; adjust theirs from Members if
            needed.
          </p>
        )}
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Saving…' : 'Save event'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
