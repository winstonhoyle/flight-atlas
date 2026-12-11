import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Dialog.module.css";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  /** `medium` for a dialog with some text and links; `wide` for text to read, up to a page's width. */
  size?: "small" | "medium" | "wide";
  children: ReactNode;
};

/** Focus starts on the child marked `data-autofocus`, else the first focusable element. */
export const Dialog = ({ open, onClose, label, size = "small", children }: DialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={[styles.dialog, size !== "small" && styles[size]].filter(Boolean).join(" ")}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.body}>{children}</div>
    </dialog>
  );
};
