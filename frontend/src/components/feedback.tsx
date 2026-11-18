import {createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode} from 'react';
import {Check, CircleAlert, X} from 'lucide-react';
import {Dialog} from '@/components/Dialog';
import {Button} from '@/components/ui/button';

/* ---------- Confirm ---------- */

export type ConfirmOptions = {
  /** A question naming the action, e.g. "Withdraw this request?" */
  title: string;
  /** What will happen, in a sentence. */
  body?: ReactNode;
  /** The same verb as the button that opened it, e.g. "Withdraw". */
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger" for removals and anything that takes points or access away. */
  tone?: 'default' | 'danger';
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

/* ---------- Toast ---------- */

type ToastTone = 'success' | 'error';
type ToastItem = {id: number; tone: ToastTone; message: string};
type Toast = {success: (message: string) => void; error: (message: string) => void};

const FeedbackContext = createContext<{confirm: Confirm; toast: Toast} | null>(null);

const TOAST_MS = 4500;

/** Provides the in-app confirm dialog and toasts to every screen. */
export function FeedbackProvider({children}: {children: ReactNode}) {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const confirm = useCallback<Confirm>((options) => {
    resolver.current?.(false);
    setPending(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function answer(value: boolean) {
    resolver.current?.(value);
    resolver.current = null;
    setPending(null);
  }

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useMemo<Toast>(() => {
    const show = (tone: ToastTone, message: string) => {
      const id = nextId.current++;
      // Keep the stack short: on a phone more than three toasts would cover the screen.
      setToasts((list) => [...list.slice(-2), {id, tone, message}]);
      window.setTimeout(() => dismiss(id), tone === 'error' ? TOAST_MS * 2 : TOAST_MS);
    };
    return {success: (message) => show('success', message), error: (message) => show('error', message)};
  }, [dismiss]);

  const value = useMemo(() => ({confirm, toast}), [confirm, toast]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <Dialog
        open={pending !== null}
        onClose={() => answer(false)}
        title={pending?.title ?? ''}
        description={pending?.body}
        hideClose
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => answer(false)}>
              {pending?.cancelLabel ?? 'Cancel'}
            </Button>
            <Button type="button" className={pending?.tone === 'danger' ? 'button-danger' : undefined} onClick={() => answer(true)} autoFocus>
              {pending?.confirmLabel}
            </Button>
          </>
        }
      />
      {/* Always in the page so screen readers announce new messages. */}
      <div className="toasts" aria-live="polite" aria-relevant="additions">
        {toasts.map((t) => (
          <div key={t.id} className={'toast toast-' + t.tone}>
            {t.tone === 'success' ? <Check size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />}
            <span>{t.message}</span>
            <button type="button" className="toast-close" aria-label="Dismiss message" onClick={() => dismiss(t.id)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}

function useFeedback() {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error('FeedbackProvider is missing.');
  return context;
}

/** Ask "are you sure?" in the app's own dialog. Resolves true when the member confirms. */
export function useConfirm(): Confirm {
  return useFeedback().confirm;
}

/** Brief confirmation after an action ("Approved", "Saved"). Use the same verb as the button. */
export function useToast(): Toast {
  return useFeedback().toast;
}
