import {useEffect, useId, useRef, type ReactNode} from 'react';
import {X} from 'lucide-react';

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
 */
export function Dialog({open, onClose, title, description, children, footer, variant = 'dialog', hideClose}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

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
        onClose();
      }}
      onClick={(event) => {
        // A click on the dimmed backdrop lands on the <dialog> element itself.
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {!hideClose && (
            <button type="button" className="button button-ghost icon-button" aria-label="Close" onClick={onClose}>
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
