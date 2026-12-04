import { useState } from "react";
import { useNavigate, type Blocker } from "react-router";
import { errorMessage } from "../../../../shared/kernel/error-message";
import { useToast } from "../../../../shared/ui/toast-provider";

/**
 * The choice the blocked navigation waits on when an upload is not confirmed: keep it as a draft
 * or discard it, then go where the Evaluator was going. The target is kept before the command
 * runs, since a discarded document makes its review screen go away.
 */
export function useUnconfirmedLeave({
  active,
  blocker,
  release,
  draft,
  discard,
  saveAll,
}: {
  /** Whether the open document or batch is an upload not yet confirmed. */
  active: boolean;
  blocker: Blocker;
  release: () => void;
  /** May answer the toast to show instead of the usual one. */
  draft?: () => Promise<string | void>;
  discard: () => Promise<unknown>;
  /**
   * "Simpan semua" of a batch: confirms what it can. Answers the toast to stay with when some is
   * left to review by hand; nothing means all is confirmed and the Evaluator goes on.
   */
  saveAll?: () => Promise<string | void>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState<"draft" | "discard" | "save">();
  const [failure, setFailure] = useState("");
  const open = active && blocker.state === "blocked";
  async function leave(kind: "draft" | "discard" | "save") {
    if (busy || blocker.state !== "blocked") return;
    const target = blocker.location;
    setBusy(kind);
    setFailure("");
    let message: string | void;
    try {
      message =
        kind === "draft"
          ? await draft?.()
          : kind === "save"
            ? await saveAll?.()
            : void (await discard());
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(undefined);
      return;
    }
    if (kind === "save") {
      setBusy(undefined);
      if (message) {
        // The dialog closes before the toast says what is left.
        if (blocker.state === "blocked") blocker.reset();
        toast(message);
        return;
      }
    } else toast(message || (kind === "draft" ? "Disimpan sebagai draf." : "Unggahan dibuang."));
    release();
    setBusy(undefined);
    void navigate(
      { pathname: target.pathname, search: target.search, hash: target.hash },
      { state: target.state as unknown },
    );
  }
  return {
    open,
    busy,
    failure,
    draft: () => void leave("draft"),
    discard: () => void leave("discard"),
    saveAll: saveAll ? () => void leave("save") : undefined,
    stay: () => {
      if (busy) return;
      setFailure("");
      if (blocker.state === "blocked") blocker.reset();
    },
  };
}
