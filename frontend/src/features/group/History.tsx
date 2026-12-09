import {useState} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {EmptyState, Row, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {calendarDay, relativeTime} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Audit = {id: string; action: string; actor_name: string; subject_name: string | null; detail: string | null; created_at: string};
type Result = {id: string; title: string; ends_on: string; standings: {name: string; completed: number; participants: number; score: number}[]};
type Progress = {visible: boolean; members: {id: string; display_name: string; service: number; brotherhood: number; leadership: number}[]};
const ACTIONS: Record<string, string> = {
  appoint: 'Appointed a Leadership Officer',
  revoke: 'Revoked a Leadership appointment',
  publish: 'Published a challenge',
  remove_entry: 'Removed a challenge entry',
};

export function LeadershipAudit({semester}: {semester: string}) {
  const [offset, setOffset] = useState(0);
  const query = useLiveQuery<Audit[]>(`/api/leadership/${semester}/audit?offset=${offset}`, CALM);
  const rows = Array.isArray(query.data) ? query.data : [];
  return (
    <section className="panel" aria-label="Leadership activity">
      <h2>Leadership activity</h2>
      <p className="muted small">Appointments, published challenges, and entry removals. Personal goals and photos stay private.</p>
      {query.error && <ErrorMessage message={query.error} />}
      {!query.data && !query.error && <SkeletonRows count={3} />}
      {query.data && !rows.length && <EmptyState title="No activity on this page" />}
      <ul className="card-rows">
        {rows.map((r) => (
          <Row
            key={r.id}
            title={ACTIONS[r.action] ?? r.action}
            detail={
              <>
                <span className="row-line">{r.subject_name}</span>
                {r.actor_name} · {relativeTime(r.created_at)}
                {r.detail ? ` · ${r.detail}` : ''}
              </>
            }
          />
        ))}
      </ul>
      <div className="profile-actions">
        <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset((v) => Math.max(0, v - 50))}>
          Newer activity
        </Button>
        <Button variant="secondary" disabled={rows.length < 50} onClick={() => setOffset((v) => v + 50)}>
          Older activity
        </Button>
      </div>
    </section>
  );
}

export function ChallengeHistory({semester}: {semester: string}) {
  const [open, setOpen] = useState(false);
  const query = useLiveQuery<Result[]>(open ? `/api/leadership/${semester}/results` : null, CALM);
  const rows = Array.isArray(query.data) ? query.data : [];
  return (
    <section className="panel" aria-label="Challenge history">
      <h2>Challenge history</h2>
      <p className="muted small">Ended challenges for the selected semester. Scores include any audited corrections.</p>
      <Button variant="secondary" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide results history' : 'Show results history'}
      </Button>
      {open && (
        <>
          {query.error && <ErrorMessage message={query.error} />}
          {!query.data && !query.error && <SkeletonRows count={2} />}
          {query.data && !rows.length && <EmptyState title="No ended challenges yet" />}
          {rows.map((r) => (
            <article key={r.id}>
              <h3>{r.title}</h3>
              <p className="muted small">Ended {calendarDay(r.ends_on)}</p>
              <ol className="card-rows pairs">
                {r.standings.map((s) => (
                  <Row key={s.name} title={s.name} trailing={`${s.score}% · ${s.completed}/${s.participants} completed`} />
                ))}
              </ol>
            </article>
          ))}
        </>
      )}
    </section>
  );
}

export function GroupProgress({semester}: {semester: string}) {
  const query = useLiveQuery<Progress>(`/api/leadership/${semester}/group-progress`, CALM);
  if (!query.data?.visible) return null;
  return (
    <section className="panel" aria-label="Group category progress">
      <h2>Group category progress</h2>
      <p className="muted small">Sharing is enabled by your officers. Individual events and absence details are private.</p>
      <ul className="card-rows">
        {(Array.isArray(query.data.members) ? query.data.members : []).map((m) => (
          <Row
            key={m.id}
            title={m.display_name}
            detail={`Service ${m.service}/6 · Brotherhood ${m.brotherhood}/3 · Leadership ${m.leadership}/4`}
          />
        ))}
      </ul>
    </section>
  );
}
