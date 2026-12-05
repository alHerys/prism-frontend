import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useToast } from "../../../../shared/ui/toast-provider";
import {
  driveBatchProgress,
  driveItemStatus,
  finishedStatus,
  firstToReview,
  unreadableLeft,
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
  const [leavingDialog, setLeavingDialog] = useState<{
    open: boolean;
    left: number;
    busy?: "save";
    /** Simpan semua finished; what it left decides between the dialog and a toast. */
    saved?: boolean;
  }>({ open: false, left: 0 });
  const [error, setError] = useState("");
  const active = batch?.items.find((item) => item.id === activeId) ?? batch?.items[0];
  const conflicts = commands.conflicts(batchId);
  const busy = batch?.items.some((item) => item.kind === "FORM_A5" && item.publishing) ?? false;
  // The tables of every OE and Rincian Penawaran are read in the background once the batch is
  // here, so a tab opened later shows them at once.
  const loaded = Boolean(batch);
  useEffect(() => {
    if (loaded) void commands.readAll(batchId);
  }, [loaded, batchId, commands]);
  useEffect(() => {
    if (!leaving || !batch) return;
    const next = nextDocument(batch, leaving);
    if (next) setActiveId(next.id);
    setLeaving(undefined);
  }, [leaving, batch]);
  // Selesai names the documents left when none of them could be read.
  const unreadable = batch && leavingDialog.open ? unreadableLeft(batch) : [];
  useEffect(() => {
    if (!leavingDialog.saved || !batch) return;
    if (unreadableLeft(batch).length) setLeavingDialog({ open: true, left: leavingDialog.left });
    else {
      setLeavingDialog({ open: false, left: 0 });
      toast(`${leavingDialog.left} dokumen perlu diperiksa sendiri.`);
    }
  }, [leavingDialog, batch, toast]);
  const inConflict = (itemId: string) =>
    commands.conflicts(batchId).some((c) => c.items.some((item) => item.id === itemId));
  function open(itemId: string) {
    // A Simpan that is still running finishes on the document it was pressed on.
    if (busy) return;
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
  /** "Konfirmasi" of the OE or Rincian Penawaran on view; the next document opens after it. */
  async function confirmSheet() {
    if (!active || active.kind === "FORM_A5") return;
    setError("");
    try {
      await commands.confirm(batchId, active.id);
      setLeaving(active.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Belum terkonfirmasi.");
    }
  }
  const back = () => navigate(`/pengadaan/${encodeURIComponent(id)}`);
  /** "Selesai": with documents left, asks to keep them as drafts, discard them or confirm them. */
  function finish() {
    if (busy) return;
    const left = batch ? driveBatchProgress(batch).total - driveBatchProgress(batch).done : 0;
    if (left > 0) setLeavingDialog({ open: true, left });
    else back();
  }
  async function leaveAs(choice: "draft" | "discard" | "save") {
    if (choice === "draft") return back();
    if (choice === "discard") {
      commands.discardRest(batchId);
      toast("Dokumen yang belum dikonfirmasi dibuang.");
      return back();
    }
    setLeavingDialog((current) => ({ ...current, busy: "save" }));
    const left = await commands.confirmRest(batchId);
    if (left === 0) return back();
    setLeavingDialog({ open: true, left, saved: true });
  }
  /** "Lewati dan selesai": the documents that could not be read are skipped. */
  function skipUnreadable() {
    const names = unreadable.map((item) => item.file.name);
    commands.discardRest(batchId);
    toast(names.length === 1 ? `${names[0]} dilewati.` : `${names.length} berkas dilewati.`);
    back();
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
    finish,
    confirmSheet,
    leaving: leavingDialog,
    setLeaving: setLeavingDialog,
    leaveAs,
    unreadable,
    skipUnreadable,
  };
}
export type DriveBatchReviewModel = ReturnType<typeof useDriveBatchReview>;
