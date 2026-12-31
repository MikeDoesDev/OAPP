import {useState} from 'react';
import {ChevronDown, History, Megaphone} from 'lucide-react';
import {EmptyState, Fold} from '@/components/kit';
import {ChallengeCard} from '@/features/group/ChallengeCard';
import {arrange, deadline, type Challenge} from '@/features/group/challengeModel';
import {todayCentral} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Shared = {memberId?: string; manager: boolean; onChange: () => void};

/** The weekly challenge: what's open now (or the last results until something is), what's coming up, and the past. */
export function ChallengeBoard({semester, memberId, manager}: {semester: string; memberId?: string; manager: boolean}) {
  const challenges = useLiveQuery<Challenge[]>('/api/leadership/' + semester + '/challenges', CALM);
  const all = Array.isArray(challenges.data) ? challenges.data : [];
  const {current, upcoming, past} = arrange(all);
  const shared = {memberId, manager, onChange: challenges.refresh};

  return (
    <div className="group-challenges">
      <section aria-labelledby="challenges-heading">
        <h2 id="challenges-heading">Weekly challenge</h2>
        {challenges.error && <p className="notice error" role="alert">{challenges.error}</p>}
        {challenges.data && all.length === 0 && (
          <EmptyState icon={Megaphone} title="No challenges published yet">
            Leadership Officers publish a new challenge for every group, usually each week. It will show up here.
          </EmptyState>
        )}
        {current.map((c) => <ChallengeCard key={c.id} challenge={c} {...shared} />)}
        {upcoming.length > 0 && <h2>Coming up</h2>}
        {upcoming.map((c) => <ChallengeCard key={c.id} challenge={c} {...shared} />)}
      </section>
      {past.length > 0 && (
        <Fold title="Past challenges" icon={History} summary={past.length === 1 ? past[0].title : `${past[0].title} and ${past.length - 1} more`}>
          {past.map((c) => <PastChallenge key={c.id} challenge={c} {...shared} />)}
        </Fold>
      )}
    </div>
  );
}

/** One line until it's opened, so past challenges don't load their results before someone wants them. */
function PastChallenge({challenge: c, ...shared}: {challenge: Challenge} & Shared) {
  const [open, setOpen] = useState(false);
  return (
    <details className="past-challenge" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>
          <h3>{c.title}</h3>
          <span className="muted small">{deadline(c, todayCentral())}</span>
        </span>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      {open && <ChallengeCard challenge={c} inFold {...shared} />}
    </details>
  );
}
