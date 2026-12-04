import { useEffect } from "react";
import { useToast } from "../../shared/ui/toast-provider";
import { takeVersionAnnouncement } from "./page-reload";

/** After the tab reloaded for a new version, says so once when the page has been drawn. */
export function VersionUpdateToast() {
  const toast = useToast();
  useEffect(() => {
    if (takeVersionAnnouncement()) toast("PRISM diperbarui ke versi terbaru.");
  }, [toast]);
  return null;
}
