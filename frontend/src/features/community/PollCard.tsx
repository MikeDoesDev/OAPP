import {useState} from 'react';
import {Badge} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {formatTime} from '@/lib/format';
import {communityApi, type Poll} from './api';
import type {Act} from './Replies';

/** One poll: its status and rules, the vote form while open, and the results once they are visible. */
export function PollCard({poll, busy, act}: {poll: Poll; busy: boolean; act: Act}) {
  const [choice, setChoice] = useState('');
  return (
    <article className="panel community-card" aria-label={poll.question}>
      <h2>{poll.question}</h2>
      <div className="community-actions">
        <Badge tone={poll.status === 'open' ? 'info' : 'neutral'}>{poll.status === 'open' ? 'Open' : poll.status === 'closed' ? 'Closed' : 'Opens soon'}</Badge>
        {/* A tally is not an adopted amendment: adoption is ratified outside the app (docs/decisions.md D4). */}
        {poll.outcome === 'passed' && <Badge tone="success">Reached {poll.threshold}%</Badge>}
        {poll.outcome === 'not_passed' && <Badge tone="danger">Below {poll.threshold}%</Badge>}
        <Badge>{poll.anonymous ? 'Anonymous results' : 'Named results'}</Badge>
      </div>
      <p className="muted small">
        Opens {formatTime(poll.opens_at)} · Closes {formatTime(poll.closes_at)}
      </p>
      {poll.threshold != null && (
        <p>
          Amendment vote: needs {poll.threshold}% Yes of the votes cast.
          {poll.outcome === 'no_votes' ? ' No votes were cast.' : ''}
          {poll.outcome === 'passed' ? ' Tally complete: the amendment takes effect only once it is ratified.' : ''}
        </p>
      )}
      {poll.voted ? (
        <p role="status">Your vote is recorded.</p>
      ) : (
        poll.status === 'open' && (
          <form
            className="community-form"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => communityApi.vote(poll.id, choice), 'Vote recorded');
            }}
          >
            <fieldset>
              <legend>Choose one option. Your vote is final.</legend>
              {poll.options.map((o) => (
                <label className="community-check" key={o.id}>
                  <input type="radio" required name={'vote-' + poll.id} value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} />
                  {o.label}
                </label>
              ))}
            </fieldset>
            <Button disabled={busy || !choice}>Submit vote</Button>
          </form>
        )
      )}
      {poll.resultsVisible ? (
        <div>
          <h3>Results · {poll.total ?? 0} votes</h3>
          <ul className="poll-results">
            {poll.options.map((o) => {
              const share = poll.total ? Math.round(((o.count ?? 0) / poll.total) * 100) : 0;
              return (
                <li key={o.id}>
                  <p className="poll-result-line">
                    <strong>{o.label}</strong>
                    <span>
                      {o.count ?? 0} · {share}%
                    </span>
                  </p>
                  <span className="poll-bar" aria-hidden="true">
                    <span style={{width: `${share}%`}} />
                  </span>
                  {o.voters && <p className="muted small">{o.voters.map((v) => v.name).join(', ') || 'No votes'}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="muted">Results are hidden until this poll closes.</p>
      )}
    </article>
  );
}
