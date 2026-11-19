import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useToast } from "../../../../shared/ui/toast-provider";
import {
  confirmsOnLeave,
  driveBatchProgress,
  driveItemStatus,
  finishedStatus,
  firstToReview,
} from "../../domain/drive-batch";
import type { DriveBatch } from "../../domain/drive-batch";
import { useDriveBatchCommands, useDriveBatchData } from "../binding";

/** The document asked for in `?dokumen=`, else the first one with work left. */
function firstDocument(batch: DriveBatch | undefined, requested: string | null) {
  if (!batch) return "";
  if (requested && batch.items.some((item) => item.id === requested)) return requested;
  return firstToReview(batch)?.id ?? "";
}

/** The next document with work left after this one, in batch order. */
function nextDocument(batch: DriveBatch, itemId: string) {
  const index = batch.items.findIndex((item) => item.id === itemId);
  const ordered = [...batch.items.slice(index + 1), ...batch.items.slice(0, index)];
  return ordered.find((item) => !finishedStatus(driveItemStatus(batch, item)));
}

export function useDriveBatchReview() {
  const { id = "", batchId = "" } = useParams();
  const [params] = useSearchParams();
  const commands = useDriveBatchCommands();
  const batch = useDriveBatchData().batches.find(
    (entry) => entry.id === batchId && entry.procurementId === id,
  );
  const navigate = useNavigate();
  const toast = useToast();
  const [activeId, setActiveId] = useState(() => firstDocument(batch, params.get("dokumen")));
  /** The document just saved or skipped; the next one opens once the batch shows it finished. */
  const [leaving, setLeaving] = useState<string>();
  const [conflictOpen, setConflictOpen] = useState(false);
  const [error, setError] = useState("");
  const active = batch?.items.find((item) => item.id === activeId) ?? batch?.items[0];
  const conflicts = commands.conflicts(batchId);
  const busy = batch?.items.some((item) => item.kind === "FORM_A5" && item.publishing) ?? false;
  useEffect(() => {
    if (!leaving || !batch) return;
    const next = nextDocument(batch, leaving);
    if (next) setActiveId(next.id);
    setLeaving(undefined);
  }, [leaving, batch]);
  const inConflict = (itemId: string) =>
    commands.conflicts(batchId).some((c) => c.items.some((item) => item.id === itemId));
  /** Leaving an OE or Rincian Penawaran confirms it, as leaving its review screen does. */
  function leave(item = active) {
    if (item && item.kind !== "FORM_A5") void commands.leave(batchId, item.id);
  }
  const exit = useRef(leave);
  exit.current = leave;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // A development remount runs this effect again at once and cancels the pending exit.
    clearTimeout(timer.current);
    return () => {
      timer.current = setTimeout(() => exit.current(), 0);
    };
  }, []);

  function open(itemId: string) {
    // A Simpan that is still running finishes on the document it was pressed on.
    if (busy) return;
    if (itemId !== active?.id) leave();
    setActiveId(itemId);
    setError("");
  }
  async function save() {
    if (active?.kind !== "FORM_A5") return;
    setError("");
    if (inConflict(active.id)) {
      setConflictOpen(true);
      return;
    }
    try {
      await commands.save(batchId, active.id);
      setLeaving(active.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Form A5 belum tersimpan.");
      if (inConflict(active.id)) setConflictOpen(true);
    }
  }
  function skip() {
    if (active?.kind !== "FORM_A5") return;
    commands.skip(batchId, active.id);
    setError("");
    setLeaving(active.id);
  }
  function finish() {
    if (busy) return;
    if (batch) {
      const { done, total } = driveBatchProgress(batch);
      // The OE or Rincian Penawaran on view is confirmed as it is left.
      const left = total - done - (active && confirmsOnLeave(batch, active) ? 1 : 0);
      if (left > 0) toast(`${left} dokumen belum selesai.`);
    }
    leave();
    navigate(`/pengadaan/${encodeURIComponent(id)}`);
  }
  return {
    procurementId: id,
    batchId,
    batch,
    active,
    commands,
    conflicts,
    conflictOpen,
    setConflictOpen,
    error,
    busy,
    open,
    save,
    skip,
    finish,
  };
}
export type DriveBatchReviewModel = ReturnType<typeof useDriveBatchReview>;
