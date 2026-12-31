import {Badge} from '@/components/kit';
import {challengeAmount, formatAmount} from '@/lib/units';
import {rankGroups, SCORING_LABELS, scoringOf, type Challenge, type Standing} from '@/features/group/challengeModel';

type Props = {
  challenge: Pick<Challenge, 'title' | 'format' | 'unit' | 'scoring'>;
  standings: Standing[];
};

/**
 * One bar per group, scaled to the leader, ranked the way the challenge was published. Groups are ranked; members never
 * are (D14): the only person on it is you, on your own group's bar.
 */
export function Leaderboard({challenge: c, standings}: Props) {
  const scoring = scoringOf(c);
  const amount = (n: number | undefined | null) => challengeAmount(Number(n ?? 0), c);
  const everyone = c.format === 'completion';
  // A share of large numbers reads best whole ("25,333 lb"); of small ones it needs its decimals ("3.1 miles").
  const perMember = (n: number | undefined) => amount(Number(n ?? 0) >= 100 ? Math.round(Number(n)) : n);
  const groups = rankGroups(standings, scoring);

  return (
    <div className="leaderboard">
      <h4>
        Leaderboard <span className="leaderboard-rule">{everyone ? 'Ranked by share done' : SCORING_LABELS[scoring]}</span>
      </h4>
      {groups.length === 0 && <p className="muted small">No groups were in this challenge.</p>}
      <ol aria-label={'Group standings for ' + c.title}>
        {groups.map((g) => (
          <li key={g.name} data-rank={g.rank ? g.rank + '.' : '–'} className={g.mine ? 'mine' : undefined}>
            <span className="leaderboard-name">
              {g.name}
              {g.mine && <Badge tone="brand">Your group</Badge>}
            </span>
            <strong className="leaderboard-value">
              {scoring === 'TOTAL' ? amount(g.total) : scoring === 'PER_MEMBER' ? `${perMember(g.per_member)} per member` : `${formatAmount(g.score)}%`}
            </strong>
            <span className="leaderboard-bar" aria-hidden="true">
              <span style={{inlineSize: `${g.share * 100}%`}} />
            </span>
            <span className="leaderboard-detail muted small">
              {scoring === 'TOTAL'
                ? `${perMember(g.per_member)} per member`
                : scoring === 'PER_MEMBER'
                  ? `${amount(g.total)} in total`
                  : `${g.completed} of ${g.participants} ${everyone ? 'done' : 'reached the target'}`}
              {g.mine && g.you != null && scoring !== 'CAPPED_AVERAGE' && (
                <>
                  {' · '}
                  <strong className="leaderboard-you">You: {amount(g.you)}</strong>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
