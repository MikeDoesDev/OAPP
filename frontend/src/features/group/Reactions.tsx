import {useEffect, useRef, useState, type ReactNode} from 'react';
import {SmilePlus} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {Button} from '@/components/ui/button';

/* The quiet reaction bar (T30): small chips for the reactions someone used, one round button to add more. */

/** The five reactions on a post, with the words a screen reader says for each. */
export const REACTIONS = [
  {emoji: '👍', name: 'thumbs up'},
  {emoji: '❤️', name: 'heart'},
  {emoji: '🔥', name: 'fire'},
  {emoji: '💪', name: 'muscle'},
  {emoji: '😂', name: 'laughing'},
] as const;

export type ReactionCount = {emoji: string; count: number; mine: boolean; names: string[]};

const nameOf = (emoji: string) => REACTIONS.find((r) => r.emoji === emoji)?.name ?? emoji;
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
/** Where the add button opens a bottom sheet instead of a popover (the same width as a bottom Sheet, kit.css). */
const NARROW = '(max-width: 760px)';
const LONG_PRESS_MS = 500;

/**
 * Hold a chip to open who reacted. A right-click (or Android's own long-press menu) does the same. The tap that ends
 * a long press doesn't also toggle the reaction.
 */
function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!onLongPress) return {handlers: {}, consumed: () => false};
  const cancel = () => window.clearTimeout(timer.current);
  return {
    handlers: {
      onPointerDown: () => {
        fired.current = false;
        cancel();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (event: React.MouseEvent) => {
        event.preventDefault();
        cancel();
        if (!fired.current) onLongPress();
        fired.current = true;
      },
    },
    /** True once, right after a long press, so the click that follows it is ignored. */
    consumed: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
  };
}

/**
 * One small chip: an emoji and its count, tinted when one of them is yours. It looks small, but its tap area is
 * 44 px (plan-wave-6 2.9).
 */
export function ReactionChip({emoji, count, mine, label, onToggle, onLongPress, disabled}: {
  emoji: string;
  count: number;
  mine: boolean;
  label: string;
  onToggle: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
}) {
  const press = useLongPress(onLongPress);
  return (
    <button
      type="button"
      className={'reaction' + (mine ? ' mine' : '')}
      aria-pressed={mine}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!press.consumed()) onToggle();
      }}
      {...press.handlers}
    >
      <span className="reaction-pill" aria-hidden="true">
        <span className="reaction-emoji">{emoji}</span>
        {count > 0 && <span className="reaction-count">{count}</span>}
      </span>
    </button>
  );
}

/** The goal-update cheer as a 👏 chip (one cheer each, as before). */
export function CheerChip({count, mine, name, onToggle}: {count: number; mine: boolean; name: string; onToggle: () => void}) {
  return (
    <ReactionChip
      emoji="👏"
      count={count}
      mine={mine}
      label={`${mine ? 'Remove your cheer' : 'Cheer'} for ${name}, ${count} so far`}
      onToggle={onToggle}
    />
  );
}

/**
 * A post's reactions: a chip for each one used, then "add reaction", which opens the five in a popover (a bottom
 * sheet on phones). Hold a chip, or use "Who reacted" in the add menu, to see who reacted.
 */
export function ReactionBar({reactions, onReact, disabled, children}: {
  reactions: ReactionCount[];
  onReact: (emoji: string, on: boolean) => void;
  disabled?: boolean;
  /** Anything that sits at the end of the row (a post's own Edit and Delete). */
  children?: ReactNode;
}) {
  const [picking, setPicking] = useState<'popover' | 'sheet' | null>(null);
  const [showingWho, setShowingWho] = useState(false);
  const used = reactions.filter((r) => r.count > 0);
  const mine = (emoji: string) => !!reactions.find((r) => r.emoji === emoji)?.mine;

  function pick(emoji: string) {
    setPicking(null);
    onReact(emoji, !mine(emoji));
  }
  function openWho() {
    setPicking(null);
    setShowingWho(true);
  }
  const choices = (
    <div className="reaction-choices">
      {REACTIONS.map((r) => (
        <button
          key={r.emoji}
          type="button"
          className={'reaction-choice' + (mine(r.emoji) ? ' mine' : '')}
          aria-pressed={mine(r.emoji)}
          aria-label={`React with ${r.name}`}
          disabled={disabled}
          onClick={() => pick(r.emoji)}
        >
          <span aria-hidden="true">{r.emoji}</span>
        </button>
      ))}
    </div>
  );
  const whoButton = used.length > 0 && (
    <Button variant="quiet" className="reaction-who" onClick={openWho}>Who reacted</Button>
  );

  return (
    <div className="reaction-bar" role="group" aria-label="Reactions">
      {used.map((r) => (
        <ReactionChip
          key={r.emoji}
          emoji={r.emoji}
          count={r.count}
          mine={r.mine}
          label={`React with ${nameOf(r.emoji)}, ${people(r.count)}`}
          disabled={disabled}
          onToggle={() => onReact(r.emoji, !r.mine)}
          onLongPress={openWho}
        />
      ))}
      <span className="reaction-add-wrap">
        <button
          type="button"
          className="reaction reaction-add"
          aria-label="Add a reaction"
          aria-expanded={picking !== null}
          aria-haspopup="dialog"
          onClick={() => setPicking(picking ? null : window.matchMedia(NARROW).matches ? 'sheet' : 'popover')}
        >
          <span className="reaction-pill" aria-hidden="true"><SmilePlus size={16} /></span>
        </button>
        {picking === 'popover' && (
          <Popover onClose={() => setPicking(null)}>
            {choices}
            {whoButton}
          </Popover>
        )}
      </span>
      {children}
      <Sheet open={picking === 'sheet'} onClose={() => setPicking(null)} title="React">
        {choices}
        {whoButton}
      </Sheet>
      <Sheet open={showingWho} onClose={() => setShowingWho(false)} title="Who reacted">
        <ul className="who-reacted">
          {used.map((r) => (
            <li key={r.emoji}>
              <span className="who-reacted-emoji" aria-hidden="true">{r.emoji}</span>
              <span>
                <span className="sr-only">{nameOf(r.emoji)}: </span>
                {r.names.length ? r.names.join(', ') : people(r.count)}
              </span>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

/** A small box under the add button. Escape, a tap outside it or a choice closes it; focus goes back to the button. */
function Popover({onClose, children}: {onClose: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const box = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box?.querySelector<HTMLElement>('button')?.focus();
    const outside = (event: PointerEvent) => {
      if (box && !box.parentElement?.contains(event.target as Node)) close.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <div ref={ref} className="reaction-popover" role="dialog" aria-label="React">
      {children}
    </div>
  );
}
