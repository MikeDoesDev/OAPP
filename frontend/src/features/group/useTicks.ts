import {useCallback, useEffect, useRef, useState} from 'react';
import {tickBox, type GroupGoal} from '@/features/group/api';
import {withBox} from '@/features/group/goalModel';

type Pending = Array<{goal: string; box: number; on: boolean}>;

/**
 * Your goals with ticks shown the moment they're tapped. Ticks are sent one after another, in the order they were
 * tapped, and stay on top of `goals` (what the server last said) until all of them are saved and newer goals have
 * arrived, so quick taps never flicker back. A tick that can't be saved goes back, and `onError` says why.
 */
export function useTicks(goals: GroupGoal[], refresh: () => Promise<void>, onError: (message: string) => void) {
  const [pending, setPending] = useState<Pending>([]);
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);

  // Every load brings a new list: with nothing left to send, it already has every saved tick.
  useEffect(() => {
    if (waiting.current === 0) setPending((all) => (all.length ? [] : all));
  }, [goals]);

  const tick = useCallback((goal: string, box: number, on: boolean) => {
    const change = {goal, box, on};
    setPending((all) => [...all, change]);
    waiting.current++;
    queue.current = queue.current.then(async () => {
      try {
        await tickBox(goal, box, on);
      } catch (e) {
        setPending((all) => all.filter((p) => p !== change));
        onError((e as Error).message);
      }
      if (--waiting.current === 0) void refresh();
    });
  }, [refresh, onError]);

  const shown = goals.map((goal) => pending.filter((p) => p.goal === goal.id).reduce((g, p) => withBox(g, p.box, p.on), goal));
  return {tick, goals: shown};
}
