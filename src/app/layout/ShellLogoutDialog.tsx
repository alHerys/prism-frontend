import * as Dialog from "@radix-ui/react-dialog";
import { CircleNotchIcon } from "@phosphor-icons/react/dist/csr/CircleNotch";
import type { RefObject } from "react";
export function ShellLogoutDialog({
  logoutOpen,
  setLogoutOpen,
  logoutCancel,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onConfirm,
  leaving,
  readings,
}: {
  logoutOpen: boolean;
  setLogoutOpen: (open: boolean) => void;
  logoutCancel: RefObject<HTMLButtonElement | null>;
  onOpenAutoFocus: (event: Event) => void;
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => void;
  /** Keluar was confirmed and its answer is awaited; the page stays covered until Masuk opens. */
  leaving: boolean;
  /** The files being read, or read and not yet used, that Keluar stops. */
  readings: readonly string[];
}) {
  return (
    <Dialog.Root open={logoutOpen} onOpenChange={(open) => leaving || setLogoutOpen(open)}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className="modal logout-dialog"
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          {...(readings.length ? {} : { "aria-describedby": undefined })}
        >
          <Dialog.Title asChild>
            <h2>Keluar dari PRISM?</h2>
          </Dialog.Title>
          {readings.length > 0 && (
            <Dialog.Description>
              Pembacaan {readings.length === 1 ? readings[0] : `${readings.length} berkas`} akan
              dibatalkan.
            </Dialog.Description>
          )}
          <div className="modal-actions">
            <button
              ref={logoutCancel}
              className="btn"
              disabled={leaving}
              onClick={() => setLogoutOpen(false)}
            >
              Tetap di PRISM
            </button>
            <button
              className="btn logout-confirm"
              aria-busy={leaving}
              disabled={leaving}
              onClick={onConfirm}
            >
              {leaving && (
                <CircleNotchIcon className="loading-indicator" size={18} aria-hidden="true" />
              )}
              Keluar
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
