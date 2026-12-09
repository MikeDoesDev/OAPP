import {useEffect, useRef, useState} from 'react';
import {Check, ChevronDown, ChevronRight, ClipboardCheck, Clock, ListChecks} from 'lucide-react';
import {useToast} from '@/components/feedback';
import {CardChip} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {shortDate} from '@/lib/format';
import {Link, navigate} from '@/lib/router';
import {useLiveQuery, ONCE} from '@/lib/useLiveQuery';

/* The three-step getting-started checklist. Completion comes from the server; this file only shows it. */

export type StepState = 'TODO' | 'WAITING' | 'DONE';
type Base = {state: StepState; to: string};
export type ProfileStep = Base & {key: 'PROFILE'; missing: string[]};
export type PointsStep = Base & {key: 'POINTS'; reviewedAt: string | null; pendingRequests: number};
export type GroupStep = Base & {key: 'GROUP'; placement: string};
export type Step = ProfileStep | PointsStep | GroupStep;
export type Onboarding = {semesterId: string; completed: number; total: number; dismissed: boolean; steps: Step[]};

export const onboardingPath = (semester: string) => '/api/me/onboarding?semester=' + encodeURIComponent(semester);
export const reviewPoints = (semester: string) => api.post<Onboarding>('/api/me/onboarding/points-reviewed', {semester});
export const dismissOnboarding = (semester: string, dismissed: boolean) => api.post<Onboarding>('/api/me/onboarding/dismiss', {semester, dismissed});

const valid = (d: unknown): d is Onboarding => !!d && typeof d === 'object' && Array.isArray((d as Onboarding).steps);

const FIELD_NAMES: Record<string, string> = {name: 'display name', cc_year: 'CC class', major: 'major', grad_month: 'graduation month', grad_year: 'graduation year'};

function list(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}

/** What each step says, and where its action leads, for its current state. */
function describe(step: Step): {title: string; body: string; action: string} {
  switch (step.key) {
    case 'PROFILE': {
      const missing = [...new Set(step.missing.map((m) => FIELD_NAMES[m] ?? m).map((m) => (m.startsWith('graduation') ? 'graduation date' : m)))];
      return step.state === 'DONE'
        ? {title: 'Complete your profile', body: 'Your basics are in. Add a photo, bio or status any time.', action: 'View profile'}
        : {title: 'Complete your profile', body: `Add your ${list(missing)} so members know who you are. A photo and bio are optional.`, action: 'Finish my profile'};
    }
    case 'POINTS':
      return step.state === 'DONE'
        ? {title: 'Review your points', body: `Reviewed${step.reviewedAt ? ' ' + shortDate(step.reviewedAt) : ''}. Missing an event later? Request points from My attendance.`, action: 'My attendance'}
        : {title: 'Review your points', body: 'Check that every event you attended this semester is on your record, and request any that are missing.', action: 'Review my points'};
    case 'GROUP':
      return step.state === 'DONE'
        ? {title: 'Join a leadership group', body: "You're in a group. This week's challenge is waiting.", action: "See this week's challenge"}
        : step.state === 'WAITING'
          ? {title: 'Join a leadership group', body: 'Awaiting placement. Your Leadership Officer will put you in a group.', action: 'View my request'}
          : {title: 'Join a leadership group', body: 'Ask to join a group to set goals and take on weekly challenges together.', action: 'Request a group'};
  }
}

const COLLAPSE_KEY = 'getting-started-collapsed';
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * "Getting started · 1 of 3" on Progress. The next step is open with its action; the others are one line each.
 * The list can be collapsed (remembered on this device) or hidden for now (saved on the server per semester),
 * and it disappears once all three are done. Me always links back to it.
 */
export function GettingStarted({semester}: {semester: string}) {
  const live = useLiveQuery<Onboarding>(onboardingPath(semester), ONCE);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState('');
  const toast = useToast();
  const data = valid(live.data) ? live.data : null;
  const last = useRef<number | null>(null);

  // Tell screen reader users when a step is completed while they're here.
  useEffect(() => {
    if (!data) return;
    if (last.current !== null && last.current !== data.completed) setAnnounce(`Getting started: ${data.completed} of ${data.total} done.`);
    last.current = data.completed;
  }, [data]);

  if (live.error && !data)
    return (
      <section className="panel getting-started" aria-labelledby="getting-started">
        <div className="card-head">
          <CardChip id="getting-started" icon={ListChecks}>
            Getting started
          </CardChip>
        </div>
        <p className="muted">Your checklist didn't load.</p>
        <Button variant="secondary" onClick={live.refresh}>
          Retry
        </Button>
      </section>
    );
  if (!data || data.dismissed || data.completed >= data.total) return null;

  const next = data.steps.find((s) => s.state === 'TODO') ?? data.steps.find((s) => s.state === 'WAITING');
  function toggle() {
    const value = !collapsed;
    setCollapsed(value);
    try {
      localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0');
    } catch {
      /* private mode: only this visit remembers */
    }
  }
  async function hide() {
    setBusy(true);
    try {
      await dismissOnboarding(semester, true);
      toast.success('Hidden. Find it again in Me.');
      live.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel getting-started" aria-labelledby="getting-started">
      <div className="card-head gs-head">
        <CardChip id="getting-started" icon={ListChecks}>
          Getting started <span className="chip-count">· {data.completed} of {data.total}</span>
        </CardChip>
        <span className="card-head-end">
          <button type="button" className="text-action" aria-expanded={!collapsed} aria-controls="getting-started-steps" onClick={toggle}>
            {collapsed ? 'Show steps' : 'Collapse'}
            <ChevronDown size={16} aria-hidden="true" className={collapsed ? '' : 'flip'} />
          </button>
        </span>
      </div>
      <div className="gs-meter" role="progressbar" aria-label="Getting started" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.completed}>
        {data.steps.map((s) => (
          <span key={s.key} className={'gs-segment ' + s.state.toLowerCase()} />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {!collapsed && (
        <>
          <ol className="gs-steps" id="getting-started-steps">
            {data.steps.map((step) => {
              const text = describe(step);
              const open = step === next;
              return (
                <li key={step.key} className={'gs-step ' + step.state.toLowerCase() + (open ? ' open' : '')} aria-current={open ? 'step' : undefined}>
                  <span className="gs-icon" aria-hidden="true">
                    {step.state === 'DONE' ? <Check size={16} /> : step.state === 'WAITING' ? <Clock size={16} /> : data.steps.indexOf(step) + 1}
                  </span>
                  <div className="gs-text">
                    <strong>
                      {text.title}
                      <span className="sr-only">{step.state === 'DONE' ? ', done' : step.state === 'WAITING' ? ', waiting' : ', to do'}</span>
                    </strong>
                    {(open || step.state === 'WAITING') && <p className="muted small">{text.body}</p>}
                    {step.key === 'POINTS' && step.pendingRequests > 0 && (
                      <p className="small gs-pending">
                        {step.pendingRequests} point {step.pendingRequests === 1 ? 'request is' : 'requests are'} waiting for an officer. Reviewing doesn't change
                        {step.pendingRequests === 1 ? ' it' : ' them'}.
                      </p>
                    )}
                    {open ? (
                      <Button asChild className="gs-action">
                        <Link to={step.to}>{text.action}</Link>
                      </Button>
                    ) : (
                      step.state !== 'DONE' && (
                        <Link className="text-action" to={step.to}>
                          {text.action}
                          <ChevronRight size={15} aria-hidden="true" />
                        </Link>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <button type="button" className="text-action gs-hide" disabled={busy} onClick={() => void hide()}>
            Hide for now
          </button>
        </>
      )}
    </section>
  );
}

/** The way back to the checklist from Me, with the count. Showing it again undoes "Hide for now". */
export function GettingStartedLink({semester}: {semester: string}) {
  const live = useLiveQuery<Onboarding>(onboardingPath(semester), ONCE);
  const toast = useToast();
  const data = valid(live.data) ? live.data : null;
  if (!data) return null;
  const done = data.completed >= data.total;
  async function open() {
    try {
      if (data!.dismissed) await dismissOnboarding(semester, false);
      navigate('/progress');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <button type="button" className="quick-link-button" onClick={() => void open()} disabled={done}>
      <ListChecks size={19} aria-hidden="true" />
      <span>
        <strong>Getting started</strong>
        <span className="muted small">{done ? 'All 3 steps done' : `${data.completed} of ${data.total} done${data.dismissed ? ' · hidden on Progress' : ''}`}</span>
      </span>
      {!done && <ChevronRight size={18} aria-hidden="true" />}
    </button>
  );
}

/**
 * On My attendance: the member confirms they've checked their record. It only marks the checklist step;
 * it never awards, requests or approves points.
 */
export function PointsReview({semester}: {semester: string}) {
  const live = useLiveQuery<Onboarding>(onboardingPath(semester), ONCE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const data = valid(live.data) ? live.data : null;
  const step = data?.steps.find((s): s is PointsStep => s.key === 'POINTS');
  if (!step) return null;

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await reviewPoints(semester);
      toast.success('Marked as reviewed');
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel points-review" aria-labelledby="points-review">
      {step.state === 'DONE' ? (
        <p id="points-review" className="points-reviewed">
          <Check size={17} aria-hidden="true" /> You reviewed your points{step.reviewedAt ? ' on ' + shortDate(step.reviewedAt) : ''}.
        </p>
      ) : (
        <>
          <div className="card-head">
            <CardChip id="points-review" icon={ClipboardCheck}>
              Checked your record?
            </CardChip>
          </div>
          <p className="muted small">
            When every event you attended is listed below, or you've requested the missing ones, mark this step done. It doesn't change or request any
            points.
          </p>
          <Button variant="secondary" disabled={busy} onClick={() => void confirm()}>
            <Check size={17} aria-hidden="true" />
            I've reviewed my points
          </Button>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
