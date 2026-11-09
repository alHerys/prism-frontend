import { useEffect, useRef } from "react";
import { errorMessage } from "../../../../shared/kernel/error-message";
import { useToast } from "../../../../shared/ui/toast-provider";
import type { DocumentRecord } from "../../domain/models";
import { useDocumentsCommands } from "../binding";

/**
 * Leaving the review screen inside the app counts as having checked the document.
 * Closing the tab unloads the page without unmounting, so it never counts.
 */
export function useConfirmOnExit(document: DocumentRecord | undefined) {
  const commands = useDocumentsCommands();
  const toast = useToast();
  const leave = useRef<() => void>(() => {});
  leave.current = () => {
    if (!document) return;
    commands.confirmOnExit(document).then(
      (state) => {
        if (state === "unresolved")
          toast(
            `${document.name} belum dapat dipakai untuk evaluasi karena masih ada nilai yang belum tersedia. Buka kembali dokumen itu untuk melengkapinya.`,
            true,
          );
      },
      (error: unknown) =>
        toast(`${document.name} belum dapat dipakai. ${errorMessage(error)}`, true),
    );
  };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    // A development remount runs this effect again at once and cancels the pending exit.
    clearTimeout(timer.current);
    return () => {
      timer.current = setTimeout(() => leave.current(), 0);
    };
  }, []);
}
