import {useEffect, useId, useRef, type ReactNode, type RefObject} from 'react';
import {X} from 'lucide-react';
import {useBackCloses} from '@/lib/router';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Short supporting text under the title. */
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons, right-aligned on desktop and full-width on phones. */
  footer?: ReactNode;
  /**
   * "dialog" is a small centered box (confirmations).
   * "sheet" slides up from the bottom on phones and is a wider centered panel on desktop (forms).
   */
  variant?: 'dialog' | 'sheet';
  /** Hide the X button when the footer already has a clear way out. */
  hideClose?: boolean;
};

/**
 * Accessible modal built on the browser's own <dialog>: focus moves inside and is trapped there,
 * Escape closes it, the page behind is inert, and focus returns to the button that opened it.
 * The phone's Back closes it before leaving the screen. A sheet on a phone has a drag handle and swipes down to close.
 */
export function Dialog({open, onClose, title, description, children, footer, variant = 'dialog', hideClose}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useBackCloses(open, onClose);
  useSwipeToClose(ref, open && variant === 'sheet', onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    return () => {
      // React can remove the dialog before the next effect observes open=false.
      // Explicit cleanup preserves keyboard focus on both close and unmount.
      if (dialog.open) dialog.close();
      if (open && opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={'modal modal-' + variant}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        // React passes the cancel event on to dialogs around this one in its tree; Escape closes only the top one.
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        // A click on the dimmed backdrop lands on the <dialog> element itself.
        if (event.target === ref.current) onClose();
      }}
    >
      {variant === 'sheet' && <div className="sheet-handle" aria-hidden="true" />}
      <div className="modal-body">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {!hideClose && (
            <button type="button" className="button button-quiet icon-button" aria-label="Close" onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </header>
        {description && (
          <p id={descriptionId} className="modal-description">
            {description}
          </p>
        )}
        {children}
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

/** A form or detail panel: bottom sheet on phones, centered panel on larger screens. */
export function Sheet(props: Omit<DialogProps, 'variant'>) {
  return <Dialog {...props} variant="sheet" />;
}

/** The phone layout, where a sheet sits at the bottom of the screen (kit.css). */
const BOTTOM_SHEET = '(max-width: 760px)';
/** A drag further than this share of the sheet's height closes it… */
const CLOSE_DISTANCE = 0.3;
/** …and so does a flick faster than this (px per ms), measured over the last moment of the drag. */
const CLOSE_SPEED = 0.5;
const SPEED_WINDOW = 100;

/**
 * Swipe down to close a bottom sheet. The sheet follows the finger once the drag is clearly downward and starts with
 * the sheet scrolled to the top; anything else (scrolling the sheet, a sideways chip row, the photo cropper) is left
 * alone. Let go far enough or fast enough and it slides away; otherwise it springs back.
 */
function useSwipeToClose(ref: RefObject<HTMLDialogElement | null>, enabled: boolean, close: () => void) {
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  useEffect(() => {
    const sheet = ref.current;
    if (!enabled || !sheet) return;
    let start: {x: number; y: number} | null = null;
    let dragging = false;
    let closing = false;
    let samples: {y: number; t: number}[] = [];
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Only from the top of the sheet's content, and never from inside something that handles touch itself.
    function canStart(event: TouchEvent): boolean {
      if (!sheet || closing || event.touches.length !== 1 || !window.matchMedia(BOTTOM_SHEET).matches) return false;
      if (event.touches[0].clientY < sheet.getBoundingClientRect().top) return false; // on the dimmed backdrop
      for (let el = event.target as Element | null; el && el !== sheet; el = el.parentElement) {
        if (el.scrollTop > 0 || getComputedStyle(el).touchAction === 'none') return false;
      }
      return sheet.scrollTop <= 0;
    }

    function move(to: string, animate: boolean) {
      if (!sheet) return;
      sheet.style.transition = animate && !reduced() ? 'transform var(--motion-move) var(--ease-out)' : 'none';
      sheet.style.transform = to;
    }

    function onStart(event: TouchEvent) {
      start = canStart(event) ? {x: event.touches[0].clientX, y: event.touches[0].clientY} : null;
      dragging = false;
      samples = [];
    }

    function onMove(event: TouchEvent) {
      if (!start) return;
      const {clientX, clientY} = event.touches[0];
      const down = clientY - start.y;
      if (!dragging) {
        // Wait until the finger has clearly chosen a direction: up or sideways belongs to the content.
        if (down < 8 && Math.abs(clientX - start.x) < 8) return;
        if (down < Math.abs(clientX - start.x)) {
          start = null;
          return;
        }
        dragging = true;
      }
      event.preventDefault();
      samples = [...samples.filter((s) => event.timeStamp - s.t < SPEED_WINDOW), {y: clientY, t: event.timeStamp}];
      move(`translateY(${Math.max(0, down)}px)`, false);
    }

    function onEnd() {
      if (!sheet || !start || !dragging) {
        start = null;
        return;
      }
      const first = samples[0];
      const last = samples[samples.length - 1];
      const speed = first && last && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const distance = (last?.y ?? start.y) - start.y;
      start = null;
      dragging = false;
      if (speed < CLOSE_SPEED && distance < sheet.offsetHeight * CLOSE_DISTANCE) {
        move('', true);
        return;
      }
      closing = true;
      if (reduced()) {
        latestClose.current();
        return;
      }
      move('translateY(100%)', true);
      // Closes when the slide ends; the timer covers a browser that skips transitionend.
      const done = (event?: Event) => {
        if (event && event.target !== sheet) return; // a button inside finishing its own transition
        clearTimeout(timer);
        sheet.removeEventListener('transitionend', done);
        latestClose.current();
      };
      const timer = setTimeout(done, 300);
      sheet.addEventListener('transitionend', done);
    }

    sheet.addEventListener('touchstart', onStart, {passive: true});
    sheet.addEventListener('touchmove', onMove, {passive: false});
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onEnd);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onEnd);
    };
  }, [ref, enabled]);
}
