import { useEffect, useRef, type ReactNode } from 'react';
import { CloseIcon } from './Icons';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  closeLabel: string;
  className: string;
  children: ReactNode;
}

/**
 * A native modal `<dialog>`: the browser makes the page inert, traps focus and closes on
 * Escape. Focus returns to whatever was focused when the dialog opened.
 */
export function Modal({ open, onClose, labelledBy, closeLabel, className, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open) {
      if (dialog.open) dialog.close();
      returnFocusRef.current?.focus();
      returnFocusRef.current = null;
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={`modal ${className}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
    >
      <div className="modal__bar">
        <button type="button" className="button button--ghost modal__close" onClick={onClose}>
          <CloseIcon />
          {closeLabel}
        </button>
      </div>
      <div className="modal__body">{children}</div>
    </dialog>
  );
}
