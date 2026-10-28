import * as Dialog from "@radix-ui/react-dialog";
import type { RefObject } from "react";
export function ShellLogoutDialog({
  logoutOpen,
  setLogoutOpen,
  logoutCancel,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onConfirm,
}: {
  logoutOpen: boolean;
  setLogoutOpen: (open: boolean) => void;
  logoutCancel: RefObject<HTMLButtonElement | null>;
  onOpenAutoFocus: (event: Event) => void;
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog.Root open={logoutOpen} onOpenChange={setLogoutOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className="modal logout-dialog"
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <Dialog.Title asChild>
            <h2>Keluar dari PRISM?</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p>Fitur keluar belum tersedia. Data dan pekerjaan Anda tidak akan diubah.</p>
          </Dialog.Description>
          <div className="modal-actions">
            <button ref={logoutCancel} className="btn" onClick={() => setLogoutOpen(false)}>
              Tetap di PRISM
            </button>
            <button className="btn logout-confirm" onClick={onConfirm}>
              Keluar
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
