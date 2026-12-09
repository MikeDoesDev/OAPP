import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {Download, Lock, Pencil, Plus} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {exportRows} from '@/features/officer/shared';
import type {EventRow} from '@/features/officer/types';
import {api} from '@/lib/api';
import {calendarDay, dayKey} from '@/lib/format';
import {CALM, ONCE, useLiveQuery} from '@/lib/useLiveQuery';

type Requirement = {
  service_min: number;
  brotherhood_min: number;
  leadership_min: number;
  gd_required: boolean;
  deadline: string;
  block_check_in: boolean;
  note: string | null;
  updated_at: string;
  updated_by_name: string;
};

type QualifyingMember = {
  id: string;
  display_name: string;
  email: string;
  qualifies: boolean;
  totalShort: number;
  gdRequired: boolean;
  gdComplete: boolean;
  categories: Array<{category: string; required: number; earned: number; short: number}>;
};

type Qualifying = {deadline: string; deadlinePassed: boolean; qualifyingCount: number; memberCount: number; members: QualifyingMember[]};

export type RequirementInput = {
  serviceMin: number;
  brotherhoodMin: number;
  leadershipMin: number;
  gdRequired: boolean;
  deadline: string;
  blockCheckIn: boolean;
  note: string | null;
};

const paths = {
  requirement: (id: string) => `/api/officer/events/${id}/requirement`,
  qualifying: (id: string) => `/api/officer/events/${id}/qualifying`,
};

function summary(r: Requirement): string {
  const parts = [
    r.service_min && `${r.service_min} Service`,
    r.brotherhood_min && `${r.brotherhood_min} Brotherhood`,
    r.leadership_min && `${r.leadership_min} Leadership`,
    r.gd_required && 'Gladiator Dash complete',
  ].filter(Boolean);
  return `${parts.join(', ')} by ${calendarDay(r.deadline)}`;
}

/**
 * Officer controls for an event's point requirement (e.g. Semi Formal: 6 Service, 3 Brotherhood, 4 Leadership by
 * Dec 1), and the list of who qualifies. Members see their own standing on Progress and on the event page.
 */
export function RequirementPanel({event}: {event: EventRow}) {
  const live = useLiveQuery<{set: boolean; requirement?: Requirement}>(paths.requirement(event.id), ONCE);
  const confirm = useConfirm();
  const toast = useToast();
  const {perms} = useSession();
  const manage = perms.canEvent(event);
  const [editing, setEditing] = useState(false);
  const [showList, setShowList] = useState(false);
  const [busy, setBusy] = useState(false);
  const req = live.data?.set ? live.data.requirement : undefined;

  async function remove() {
    const yes = await confirm({
      title: 'Remove the point requirement?',
      body: `${event.title} will be open to everyone. Members stop seeing it under Requirements.`,
      confirmLabel: 'Remove requirement',
      tone: 'danger',
    });
    if (!yes) return;
    setBusy(true);
    try {
      await api.post(paths.requirement(event.id) + '/remove', {});
      toast.success('Requirement removed');
      setShowList(false);
      live.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="requirement-heading">
      <div className="section-heading">
        <h2 id="requirement-heading">Point requirement</h2>
        {!manage ? null : req ? (
          <div className="button-row">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              Edit
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          </div>
        ) : (
          live.data && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Plus size={17} aria-hidden="true" />
              Set a requirement
            </Button>
          )
        )}
      </div>
      {live.error && <ErrorMessage message={live.error} />}
      {!live.data && !live.error && <SkeletonRows count={1} label="Loading requirement" />}
      {live.data && !req && (
        <p className="muted small">Open to everyone. Set a requirement to limit this event to members who reach a point bar by a deadline, like Semi.</p>
      )}
      {req && (
        <>
          <p className="req-summary">
            <Lock size={16} aria-hidden="true" /> <strong>{summary(req)}</strong>
          </p>
          <p className="muted small">
            {req.block_check_in ? 'Check-in is refused for members who don\'t qualify.' : 'Members who don\'t qualify can still check in; they are flagged below.'}
            {req.note ? ` Members see: "${req.note}"` : ''}
          </p>
          {!showList ? (
            <Button onClick={() => setShowList(true)}>See who qualifies</Button>
          ) : (
            <QualifyingList event={event} />
          )}
        </>
      )}
      {editing && (
        <RequirementSheet
          event={event}
          current={req}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            live.refresh();
          }}
        />
      )}
    </section>
  );
}

function shortText(m: QualifyingMember): string {
  const parts = m.categories.filter((c) => c.short > 0).map((c) => `${c.short} ${c.category}`);
  if (m.gdRequired && !m.gdComplete) parts.push('Gladiator Dash');
  return parts.length ? 'Needs ' + parts.join(', ') : '';
}

function QualifyingList({event}: {event: EventRow}) {
  const live = useLiveQuery<Qualifying>(paths.qualifying(event.id), CALM);
  const [filter, setFilter] = useState<'all' | 'yes' | 'no'>('all');
  const data = live.data && Array.isArray(live.data.members) ? live.data : null;
  const rows = (data?.members ?? []).filter((m) => filter === 'all' || (filter === 'yes') === m.qualifies);
  const categories = data?.members[0]?.categories.map((c) => c.category) ?? [];

  return (
    <div className="qualifying">
      {live.error && <ErrorMessage message={live.error} />}
      {!data && !live.error && <SkeletonRows count={3} label="Loading who qualifies" />}
      {data && (
        <>
          <div className="row-with-action">
            <p>
              <strong>
                {data.qualifyingCount} of {data.memberCount}
              </strong>{' '}
              active members qualify{data.deadlinePassed ? ' (final: the deadline has passed)' : ' so far'}.
            </p>
            <Button
              variant="quiet"
              onClick={() =>
                exportRows(
                  event.title.toLowerCase().replace(/\W+/g, '-') + '-qualifying',
                  data.members.map((m) => ({
                    name: m.display_name,
                    email: m.email,
                    qualifies: m.qualifies ? 'Yes' : 'No',
                    ...Object.fromEntries(m.categories.map((c) => [c.category, `${c.earned} / ${c.required}`])),
                    ...(m.gdRequired ? {gladiator_dash: m.gdComplete ? 'Complete' : 'Not complete'} : {}),
                  })),
                )
              }
            >
              <Download size={16} aria-hidden="true" />
              Export CSV
            </Button>
          </div>
          <div className="chip-row" role="group" aria-label="Show members">
            {(
              [
                ['all', 'Everyone'],
                ['yes', 'Qualify'],
                ['no', "Don't qualify yet"],
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" className={filter === value ? 'chip active' : 'chip'} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {label}
              </button>
            ))}
          </div>
          <DataTable
            label="Who qualifies"
            rows={rows}
            rowKey={(m) => m.id}
            empty={<p className="muted">No one matches this filter.</p>}
            columns={[
              {
                header: 'Member',
                primary: true,
                cell: (m) => (
                  <>
                    <strong>{m.display_name}</strong>
                    {!m.qualifies && <div className="small muted">{shortText(m)}</div>}
                  </>
                ),
              },
              ...categories.map((category) => ({
                header: category,
                numeric: true,
                cell: (m: QualifyingMember) => {
                  const c = m.categories.find((x) => x.category === category)!;
                  return (
                    <span className={c.short === 0 ? 'total met' : 'total'}>
                      {c.earned} / {c.required}
                    </span>
                  );
                },
              })),
              ...(data.members[0]?.gdRequired ? [{header: 'Gladiator Dash', cell: (m: QualifyingMember) => (m.gdComplete ? 'Complete' : 'Not yet')}] : []),
              {header: 'Status', cell: (m) => <Badge tone={m.qualifies ? 'success' : 'neutral'}>{m.qualifies ? 'Qualifies' : 'Not yet'}</Badge>},
            ]}
          />
        </>
      )}
    </div>
  );
}

/** Reads the requirement fields from a form. Returns the input, or an error message to show. */
export function readRequirement(f: FormData, eventDay: string | null): RequirementInput | string {
  const input: RequirementInput = {
    serviceMin: Number(f.get('service') || 0),
    brotherhoodMin: Number(f.get('brotherhood') || 0),
    leadershipMin: Number(f.get('leadership') || 0),
    gdRequired: f.get('gd') === 'on',
    deadline: String(f.get('deadline') ?? ''),
    blockCheckIn: f.get('block') === 'on',
    note: String(f.get('note') ?? '').trim() || null,
  };
  if (input.serviceMin + input.brotherhoodMin + input.leadershipMin === 0 && !input.gdRequired) return 'Set at least one minimum, or require Gladiator Dash.';
  if (!input.deadline) return 'Choose the date the points must be earned by.';
  if (eventDay && input.deadline > eventDay) return 'The "earned by" date must be on or before the day of the event.';
  return input;
}

export const saveRequirement = (eventId: string, input: RequirementInput) => api.post<unknown>(paths.requirement(eventId), input);

/** The requirement inputs, shared by the event page and the Create event form. */
export function RequirementFields({current, eventDay}: {current?: Requirement; eventDay: string | null}) {
  return (
    <>
      <p className="wide preset-line">
        <button
          type="button"
          className="chip"
          onClick={(e) => {
            const form = e.currentTarget.form!;
            (form.elements.namedItem('service') as HTMLInputElement).value = '6';
            (form.elements.namedItem('brotherhood') as HTMLInputElement).value = '3';
            (form.elements.namedItem('leadership') as HTMLInputElement).value = '4';
          }}
        >
          Use the semester requirement (6 / 3 / 4)
        </button>
      </p>
      <Field label="Service points">
        <input name="service" type="number" min={0} max={1000} step={1} required defaultValue={current?.service_min ?? 0} />
      </Field>
      <Field label="Brotherhood points">
        <input name="brotherhood" type="number" min={0} max={1000} step={1} required defaultValue={current?.brotherhood_min ?? 0} />
      </Field>
      <Field label="Leadership points">
        <input name="leadership" type="number" min={0} max={1000} step={1} required defaultValue={current?.leadership_min ?? 0} />
      </Field>
      <Field label="Earned by" hint="Points count when their event happened by the end of this day.">
        <input name="deadline" type="date" required max={eventDay ?? undefined} defaultValue={current?.deadline ?? eventDay ?? ''} />
      </Field>
      <label className="checkbox-label wide">
        <input type="checkbox" name="gd" defaultChecked={current?.gd_required ?? false} />
        Gladiator Dash must be complete
      </label>
      <label className="checkbox-label wide">
        <input type="checkbox" name="block" defaultChecked={current?.block_check_in ?? false} />
        <span>
          Refuse check-in to members who don't qualify
          <span className="small muted check-hint">Off: everyone can check in, and members who don't qualify are only flagged in the list.</span>
        </span>
      </label>
      <Field label="Note for members" optional className="wide" hint='e.g. "Required to buy a Semi ticket"'>
        <input name="note" maxLength={300} defaultValue={current?.note ?? ''} />
      </Field>
    </>
  );
}

function RequirementSheet({event, current, onClose, onSaved}: {event: EventRow; current?: Requirement; onClose: () => void; onSaved: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const eventDay = dayKey(event.opens_at);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = readRequirement(new FormData(e.currentTarget), eventDay);
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveRequirement(event.id, input);
      toast.success('Requirement saved');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={current ? 'Edit point requirement' : 'Set a point requirement'} description={`Who can attend ${event.title}. Leave a category at 0 if it doesn't count.`}>
      <form className="form-grid" onSubmit={submit}>
        <RequirementFields current={current} eventDay={eventDay} />
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Saving…' : 'Save requirement'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
