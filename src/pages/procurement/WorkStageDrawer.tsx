import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { ListNumbers } from "@phosphor-icons/react/dist/csr/ListNumbers";
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import type { ReactNode } from "react";

/**
 * Below 1024 px the column of Tahap Kerja waits in a drawer, opened by a button naming the stage
 * shown. Choosing in the drawer closes it and returns focus to that button, unless the choice
 * brings a card of Dokumen into focus instead.
 */
export function WorkStageDrawer({
  label,
  children,
}: {
  label: string;
  /** The column, given what closes the drawer once a stage or a card of Dokumen is chosen. */
  children: (close: { toButton: () => void; toCard: () => void }) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  // A card of Dokumen takes focus itself, so the button must not take it back.
  const skipFocusReturn = useRef(false);
  const close = (skip: boolean) => {
    skipFocusReturn.current = skip;
    setOpen(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className="btn work-stage-drawer-trigger">
          <ListNumbers aria-hidden="true" />
          Tahap: {label}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="navigation-scrim" />
        <Dialog.Content
          className="work-stage-drawer"
          ref={panel}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            skipFocusReturn.current = false;
            const current = panel.current;
            (
              current?.querySelector<HTMLElement>('[aria-current="step"]') ??
              current?.querySelector<HTMLElement>("a")
            )?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (skipFocusReturn.current) event.preventDefault();
          }}
        >
          <Dialog.Title className="sr-only">Tahap Kerja</Dialog.Title>
          <div className="work-stage-drawer-content">
            {children({ toButton: () => close(false), toCard: () => close(true) })}
          </div>
          <Dialog.Close asChild>
            <button
              type="button"
              className="work-stage-drawer-close"
              aria-label="Tutup Tahap Kerja"
            >
              <CaretLeft size={16} aria-hidden="true" />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
