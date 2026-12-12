import {useRef, type MouseEvent, type PointerEvent} from 'react';
import {CalendarClock, ChartColumn, Check, ClipboardCheck, HeartHandshake, Megaphone, Sparkles, type LucideIcon} from 'lucide-react';
import {Card} from '@/components/kit';
import {Link} from '@/lib/router';
import type {NotificationItem} from './api';
import {shortWhen} from './when';

/** Each kind's icon, circle color (notifications.css) and the detail line under the title. */
const kinds: Record<NotificationItem['type'], {icon: LucideIcon; tone: string; detail: string}> = {
  REQUEST_DECISION: {icon: ClipboardCheck, tone: 'request', detail: 'Request decision'},
  POST: {icon: Megaphone, tone: 'post', detail: 'Bulletin post'},
  POLL: {icon: ChartColumn, tone: 'poll', detail: 'Poll'},
  MANDATORY_EVENT: {icon: CalendarClock, tone: 'event', detail: 'Mandatory event'},
  RECAP: {icon: Sparkles, tone: 'recap', detail: 'Semester recap'},
  BUDDY: {icon: HeartHandshake, tone: 'buddy', detail: 'Accountability buddy'},
};

/** One notification: the whole card opens its screen; unread ones swipe left (or use the check button) to mark read. */
export function NotificationCard({item, onRead, onNavigate}: {item: NotificationItem; onRead: () => void; onNavigate?: () => void}) {
  const kind = kinds[item.type] ?? kinds.POST;
  const Icon = kind.icon;
  const swipe = useSwipeLeft(item.read ? undefined : onRead);
  return (
    <li className="notification-item">
      {!item.read && (
        <span className="notification-swipe-reveal" aria-hidden="true">
          <Check size={18} />
          Read
        </span>
      )}
      <Card as="article" className={'notification-card' + (item.read ? '' : ' unread')} {...swipe}>
        <span className={'notification-icon ' + kind.tone} aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="notification-body">
          <div className="notification-top">
            <Link className="notification-link" to={item.href} onClick={onNavigate}>
              {item.title}
            </Link>
            <span className="notification-when">
              {!item.read && <span className="notification-dot" />}
              <span className="sr-only">{item.read ? 'Read, ' : 'Unread, '}</span>
              <time dateTime={item.occurredAt}>{shortWhen(item.occurredAt)}</time>
            </span>
          </div>
          <p className="notification-detail">{kind.detail}</p>
        </div>
        {!item.read && (
          <button type="button" className="button button-quiet icon-button notification-read" aria-label={`Mark ${item.title} as read`} title="Mark as read" onClick={onRead}>
            <Check size={20} aria-hidden="true" />
          </button>
        )}
      </Card>
    </li>
  );
}

const DECIDE = 8; // px before the finger has chosen a direction
const SWIPE = 0.3; // share of the card's width that counts as a swipe

/**
 * Swipe left with a finger or pen to run `action`; vertical moves stay page scrolling (touch-action: pan-y in CSS).
 * The card follows the finger and springs back; with reduced motion it snaps back. A swipe never also opens the link
 * or presses the mark-read button it started on.
 */
function useSwipeLeft(action: (() => void) | undefined) {
  const gesture = useRef<{x: number; y: number; swiping: boolean} | null>(null);
  const swiped = useRef(false);
  if (!action) return {};

  function slide(card: HTMLElement, x: number, animate: boolean) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.style.transition = animate && !reduced ? 'transform var(--motion-move) var(--ease-out)' : 'none';
    card.style.transform = x ? `translateX(${x}px)` : '';
  }

  function end(event: PointerEvent<HTMLElement>, finished: boolean) {
    const start = gesture.current;
    gesture.current = null;
    if (!start?.swiping) return;
    const card = event.currentTarget;
    slide(card, 0, true);
    if (finished && start.x - event.clientX > card.offsetWidth * SWIPE) action?.();
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      swiped.current = false;
      gesture.current = event.pointerType === 'mouse' ? null : {x: event.clientX, y: event.clientY, swiping: false};
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = gesture.current;
      if (!start) return;
      const dx = event.clientX - start.x;
      if (!start.swiping) {
        const dy = Math.abs(event.clientY - start.y);
        if (Math.abs(dx) < DECIDE && dy < DECIDE) return;
        if (dx > 0 || dy > Math.abs(dx)) {
          gesture.current = null;
          return;
        }
        start.swiping = swiped.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      slide(event.currentTarget, Math.min(0, dx), false);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, false),
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!swiped.current) return;
      swiped.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
