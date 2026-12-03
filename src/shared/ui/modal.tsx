import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useId, useRef } from "react";

export function Modal({
  className,
  open,
  onOpenChange,
  title,
  description,
  fallbackFocus,
  closeFocus,
  children,
}: {
  className?: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: string;
  /** Where focus goes when the element that opened this dialog is gone or disabled. */
  fallbackFocus?: string;
  /** Where focus goes on closing instead of the opener, when that element is there. */
  closeFocus?: string;
  children: ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const descriptionId = useId();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className={`modal${className ? ` ${className}` : ""}`}
          aria-describedby={description ? descriptionId : undefined}
          // A toast above the dialog takes its own clicks, such as its Lihat, without closing it.
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest(".toast"))
              event.preventDefault();
          }}
          onOpenAutoFocus={() => {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            const preferred = closeFocus ? document.querySelector<HTMLElement>(closeFocus) : null;
            const target = preferred
              ? preferred
              : opener.current?.isConnected &&
                  opener.current !== document.body &&
                  !opener.current.matches(":disabled")
                ? opener.current
                : fallbackFocus
                  ? document.querySelector<HTMLElement>(fallbackFocus)
                  : null;
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <Dialog.Title asChild>
            <h2>{title}</h2>
          </Dialog.Title>
          {description && (
            <Dialog.Description id={descriptionId} asChild>
              <p>{description}</p>
            </Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
