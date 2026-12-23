import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../atoms/Icon';

/**
 * A sheet over the page with a title and a close button, built on the browser's
 * own modal dialog: the page behind it cannot be reached by Tab or a screen
 * reader, Esc and a phone's back gesture close it, and focus goes back to the
 * button that opened it. Focus starts on the control marked `data-autofocus`,
 * which in a sheet that deletes something is the one that does not. It is open
 * for as long as it is rendered; every way of closing it calls `onClose`.
 * Cobalt has no sheet yet (Q-Labs/cobalt#41), so this is local.
 */
export function Sheet({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  // A layout effect, because its cleanup runs while the dialog is still in the
  // page: only a dialog that is closed, not just removed, gives focus back.
  useLayoutEffect(() => {
    const dialog = ref.current!; // rendered below, always
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={onClose}
      // The dialog itself is only hit outside its content. The press must start there
      // too, so dragging to select text and letting go outside loses nothing typed.
      onMouseDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressedOutside.current && e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal">
        <div className="modal-head sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon.Close /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
