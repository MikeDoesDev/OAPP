import {useState} from 'react';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';
import {Megaphone} from 'lucide-react';
import {EmptyState} from '@/components/kit';
import {ChallengeCard} from '@/features/group/ChallengeCard';
import type {Challenge} from '@/features/group/challengeModel';

/** Public challenge list: active first, then upcoming, then past. */
export function ChallengeBoard({semester, memberId, manager}: {semester: string; memberId?: string; manager: boolean}) {
  const challenges = useLiveQuery<Challenge[]>('/api/leadership/' + semester + '/challenges', CALM);
  const [showPast, setShowPast] = useState(false);
  const all = Array.isArray(challenges.data) ? challenges.data : [];
  const active = all.filter(c => c.status === 'active');
  const upcoming = all.filter(c => c.status === 'upcoming');
  const past = all.filter(c => c.status === 'past');

  return (
    <section className="panel" aria-labelledby="challenges-heading">
      <h2 id="challenges-heading">Weekly challenges</h2>
      <p className="muted">
        Self-reported. Every entry adds to your group's total, and groups are ranked by their total or per member, as
        each challenge says. Groups are fixed when a challenge is published. Challenge scores never change attendance
        points.
      </p>
      {challenges.error && <p className="notice error" role="alert">{challenges.error}</p>}
      {challenges.data && all.length === 0 && (
        <EmptyState icon={Megaphone} title="No challenges published yet">
          Leadership Officers publish a new challenge for every group, usually each week. It will show up here.
        </EmptyState>
      )}
      {active.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
      {upcoming.length > 0 && <h3>Coming up</h3>}
      {upcoming.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
      {past.length > 0 && (
        <details onToggle={e => setShowPast((e.target as HTMLDetailsElement).open)}>
          <summary>Past challenges ({past.length})</summary>
          {/* Mounted only when opened, so collapsed past challenges don't keep fetching standings. */}
          {showPast && past.map(c => <ChallengeCard key={c.id} challenge={c} memberId={memberId} manager={manager} onChange={challenges.refresh}/>)}
        </details>
      )}
    </section>
  );
}
