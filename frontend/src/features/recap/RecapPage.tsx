import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ChevronLeft, ChevronRight, Download, Share2} from 'lucide-react';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import {ErrorMessage} from '@/components/ErrorMessage';
import {PageHeader, Skeleton} from '@/components/kit';
import {monthName, plural, recapIsOpen, recapOpensOn, recapPath, recapSummary, type Recap} from '@/features/recap/api';
import {renderShareCard, shareCardFileName} from '@/features/recap/shareCard';
import {calendarDay} from '@/lib/format';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import './recap.css';

/** "Your semester": a short sequence of cards about the member's own semester, ending with a card to share or save. */
export function RecapPage() {
  const {semester, semesters, setSemester} = useSession();
  const current = semesters.find((s) => s.id === semester);
  const open = recapIsOpen(current);
  const {data, error} = useLiveQuery<Recap>(open ? recapPath(semester) : null, ONCE);
  const others = semesters.filter((s) => s.id !== semester && recapIsOpen(s));
  const opensOn = current ? recapOpensOn(current) : null;

  return (
    <>
      <PageHeader title="Your semester" description="Your own numbers, start to finish. Nobody else's, and no rankings." back={{to: '/progress', label: 'My progress'}} />
      {!open ? (
        <section className="panel recap-waiting">
          <h2>{current?.name ?? 'This semester'}'s recap isn't ready yet</h2>
          <p className="muted">{opensOn ? `It opens on ${calendarDay(opensOn, {month: 'long', day: 'numeric'})}, two weeks before the semester ends.` : 'It opens when the semester ends.'}</p>
        </section>
      ) : error ? (
        <ErrorMessage message={error} />
      ) : !data ? (
        <div className="recap-loading" role="status" aria-label="Loading your recap">
          <Skeleton width="100%" height={420} radius={24} />
        </div>
      ) : (
        <RecapStory key={data.semester.id} recap={data} />
      )}
      {others.length > 0 && (
        <nav className="recap-others" aria-label="Other semesters">
          <span className="muted">Other recaps:</span>
          {others.map((s) => (
            <Button key={s.id} variant="secondary" onClick={() => setSemester(s.id)}>
              {s.name}
            </Button>
          ))}
        </nav>
      )}
    </>
  );
}

type Card = {key: string; label: string; body: ReactNode};

function cards(r: Recap): Card[] {
  return [
    {
      key: 'intro',
      label: 'Your semester',
      body: (
        <>
          <p className="recap-eyebrow">{r.semester.name}</p>
          <h2 className="recap-title">{r.firstName ? `${r.firstName}, you showed up.` : 'You showed up.'}</h2>
          <Big value={r.eventsAttended} label={r.eventsAttended === 1 ? 'event attended' : 'events attended'} />
          <p className="recap-note">{r.eventsAttended > 0 ? 'Every one of them counted. Here is your semester, card by card.' : 'Here is your semester, card by card.'}</p>
        </>
      ),
    },
    {
      key: 'points',
      label: 'Points',
      body: (
        <>
          <p className="recap-eyebrow">Points</p>
          <Big value={`${r.categoriesCompleted} of ${r.categories.length}`} label="categories complete" />
          <ul className="recap-bars">
            {r.categories.map((c) => (
              <li key={c.name} className={c.complete ? 'complete' : undefined}>
                <span className="recap-bar-name">{c.name}</span>
                <span className="recap-bar-value">
                  {c.earned} of {c.required}
                  {c.complete ? ' · complete' : ''}
                </span>
                <span className="recap-bar" aria-hidden="true">
                  <span style={{width: `${c.required ? Math.min(100, (100 * c.earned) / c.required) : 100}%`}} />
                </span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      key: 'attendance',
      label: 'Showing up',
      body: (
        <>
          <p className="recap-eyebrow">Mandatory meetings</p>
          {r.mandatoryPercent === null ? (
            <h2 className="recap-title">No mandatory meetings were held.</h2>
          ) : (
            <Big value={`${r.mandatoryPercent}%`} label={`attended: ${r.mandatoryAttended} of ${r.mandatoryHeld} held`} />
          )}
          <dl className="recap-facts">
            <div>
              <dt>Longest streak</dt>
              <dd>{plural(r.longestStreak, 'meeting')} in a row</dd>
            </div>
          </dl>
          <p className="recap-note">Excused absences never break a streak.</p>
        </>
      ),
    },
    {
      key: 'moments',
      label: 'Highlights',
      body: (
        <>
          <p className="recap-eyebrow">Highlights</p>
          {r.firstEvent || r.busiestMonth ? (
            <dl className="recap-facts recap-facts-large">
              {r.firstEvent && (
                <div>
                  <dt>Your first event</dt>
                  <dd>{r.firstEvent.title}</dd>
                  <dd className="recap-fact-detail">{calendarDay(r.firstEvent.on, {month: 'long', day: 'numeric'})}</dd>
                </div>
              )}
              {r.busiestMonth && (
                <div>
                  <dt>Your busiest month</dt>
                  <dd>{monthName(r.busiestMonth.month)}</dd>
                  <dd className="recap-fact-detail">{plural(r.busiestMonth.events, 'event')} attended</dd>
                </div>
              )}
            </dl>
          ) : (
            <h2 className="recap-title">Your highlights start at your first event.</h2>
          )}
        </>
      ),
    },
    {
      key: 'beyond',
      label: 'Beyond points',
      body: (
        <>
          <p className="recap-eyebrow">Beyond points</p>
          <dl className="recap-trio">
            <div>
              <dt>Gladiator Dash</dt>
              <dd className={r.gdComplete ? 'done' : undefined}>{r.gdComplete ? 'Complete' : 'Not complete'}</dd>
            </div>
            <div>
              <dt>Goals completed</dt>
              <dd>{r.goalsCompleted}</dd>
            </div>
            <div>
              <dt>Challenge entries logged</dt>
              <dd>{r.challengeRounds}</dd>
            </div>
          </dl>
        </>
      ),
    },
    {key: 'share', label: 'Share your card', body: <ShareCard recap={r} />},
  ];
}

function Big({value, label}: {value: ReactNode; label: string}) {
  return (
    <p className="recap-big">
      <strong>{value}</strong>
      <span>{label}</span>
    </p>
  );
}

/** The cards scroll sideways with native snapping: swipe on phones, buttons and arrow keys everywhere. */
function RecapStory({recap}: {recap: Recap}) {
  const list = cards(recap);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // The card a button or key is scrolling to. Until the scroll arrives there, the in-between positions don't change
  // the current card, so a quick second press still counts from where the first one was going. A swipe or wheel takes over.
  const heading = useRef<number | null>(null);

  const go = (to: number) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(list.length - 1, to));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.current = target;
    el.scrollTo({left: target * el.clientWidth, behavior: reduced ? 'auto' : 'smooth'});
    setIndex(target);
  };
  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const position = el.scrollLeft / el.clientWidth;
    if (heading.current !== null) {
      if (Math.abs(position - heading.current) > 0.02) return;
      heading.current = null;
    }
    setIndex(Math.round(position));
  };

  return (
    <section className="recap-story" aria-roledescription="carousel" aria-label={`${recap.semester.name} recap`}>
      <div
        ref={track}
        className="recap-track"
        tabIndex={0}
        aria-label="Recap cards: use the arrow keys or swipe"
        onScroll={onScroll}
        onPointerDown={() => (heading.current = null)}
        onWheel={() => (heading.current = null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
        }}
      >
        {list.map((card, i) => (
          <section
            key={card.key}
            className={'recap-card' + (i === index ? ' is-active' : '')}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${list.length}: ${card.label}`}
          >
            <div className="recap-card-inner">{card.body}</div>
          </section>
        ))}
      </div>
      <div className="recap-controls">
        <Button variant="secondary" className="icon-button" aria-label="Previous card" disabled={index === 0} onClick={() => go(index - 1)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </Button>
        <ol className="recap-dots">
          {list.map((card, i) => (
            <li key={card.key}>
              <button type="button" aria-label={`Card ${i + 1}: ${card.label}`} aria-current={i === index ? 'step' : undefined} onClick={() => go(i)} />
            </li>
          ))}
        </ol>
        <Button variant="secondary" className="icon-button" aria-label="Next card" disabled={index === list.length - 1} onClick={() => go(index + 1)}>
          <ChevronRight size={20} aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}

/** The last card: a preview of the 1080×1350 PNG, and Share (where the phone can) or Download. */
function ShareCard({recap}: {recap: Recap}) {
  const [png, setPng] = useState<{blob: Blob; url: string} | null>(null);
  const [failed, setFailed] = useState('');
  const fileName = shareCardFileName(recap);

  useEffect(() => {
    let url = '';
    let cancelled = false;
    renderShareCard(recap).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPng({blob, url});
      },
      () => setFailed('Your card could not be drawn on this device.'),
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recap]);

  const file = png ? new File([png.blob], fileName, {type: 'image/png'}) : null;
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({files: [file]});

  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({files: [file], title: `My ${recap.semester.name} with One Army`});
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFailed('Sharing did not work. Download the card instead.');
    }
  };
  const download = () => {
    if (!png) return;
    const link = document.createElement('a');
    link.href = png.url;
    link.download = fileName;
    link.click();
  };

  return (
    <div className="recap-share">
      <div className="recap-share-text">
        <p className="recap-eyebrow">Share it</p>
        <h2 className="recap-title">Your card</h2>
        <p className="recap-note">Your own numbers and your first name. Post it, or keep it.</p>
        <div className="recap-share-actions">
          {canShare && (
            <Button onClick={() => void share()}>
              <Share2 size={18} aria-hidden="true" />
              Share
            </Button>
          )}
          <Button variant={canShare ? 'secondary' : 'primary'} className={canShare ? 'recap-secondary' : undefined} disabled={!png} onClick={download}>
            <Download size={18} aria-hidden="true" />
            Download
          </Button>
        </div>
        {failed && <p className="recap-error" role="alert">{failed}</p>}
      </div>
      <figure className="recap-preview">
        {png ? <img src={png.url} width={1080} height={1350} alt={recapSummary(recap)} /> : <Skeleton width="100%" height="100%" radius={16} />}
      </figure>
    </div>
  );
}
