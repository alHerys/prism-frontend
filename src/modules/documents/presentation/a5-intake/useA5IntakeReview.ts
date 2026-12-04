import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { unfinished, validateIntakeDraft } from "../../domain/intake";
import { useA5IntakeCommands, useA5IntakeData } from "../binding";
import { useUnsavedReview } from "../common/useUnsavedReview";
import { useUnconfirmedLeave } from "../common/useUnconfirmedLeave";
export function useA5IntakeReview() {
  const { id = "", batchId = "" } = useParams();
  const commands = useA5IntakeCommands();
  const saveConfirms = commands.reviewWorkflow === "SAVE_CONFIRMS";
  const data = useA5IntakeData();
  const batch = data.batches.find((b) => b.id === batchId && b.procurementId === id);
  const navigate = useNavigate();
  const [activeId, setActive] = useState("");
  const [hashOpen, setHashOpen] = useState(true);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [rejectedOpen, setRejectedOpen] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const autoChecked = useRef("");
  const pending = batch?.items.some((i) => i.phase === "queued" || i.phase === "reading") ?? false;
  const hashConflicts = commands.hashConflicts(batchId);
  const conflicts = commands.conflicts(batchId);
  const extractionSignature =
    batch?.items.map((i) => `${i.id}:${i.candidate?.vendorName ?? i.phase}`).join("|") ?? "";
  const conflictFingerprint = conflicts.map((c) => c.key).join("|");
  const unfinishedItems = batch?.items.filter(unfinished) ?? [];
  const unresolved = unfinishedItems.length > 0;
  const publishing = batch?.items.some((i) => i.publishing) ?? false;
  const { blocker, release } = useUnsavedReview(unresolved && !leaving);
  // Nothing of an unconfirmed item is on the server yet: a draft keeps the batch in this tab,
  // to be continued from the Pengadaan; discarding drops it.
  /** Lets the batch go once the review is left; what is confirmed stays with the Pengadaan. */
  function dropBatch() {
    setLeaving(true);
    commands.discard(batchId);
  }
  const upload = useUnconfirmedLeave({
    active: unresolved,
    blocker,
    release,
    draft: async () => {},
    discard: async () => dropBatch(),
    // As on the Drive review: confirms each Form A5 that needs no look of its own.
    saveAll: async () => {
      const left = await commands.confirmRest(batchId);
      if (left) return `${left} Form A5 perlu diperiksa sendiri.`;
      dropBatch();
    },
  });
  const unconfirmedSubject = `${unfinishedItems.length} Form A5`;
  const active = batch?.items.find((i) => i.id === activeId) ?? batch?.items[0];
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      pending ||
      autoChecked.current === extractionSignature ||
      !batch ||
      (rejectedOpen && batch.rejected.length > 0)
    )
      return;
    autoChecked.current = extractionSignature;
    if (conflictFingerprint) setConflictOpen(true);
  }, [pending, batch, conflictFingerprint, rejectedOpen, extractionSignature]);
  useEffect(() => {
    tabs.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active?.id]);
  function exit() {
    if (publishing) return;
    dropBatch();
    if (blocker.state === "blocked") blocker.proceed();
    else setTimeout(() => navigate(`/pengadaan/${id}?tab=ringkasan&sumber=manual`), 0);
  }
  function back() {
    // The guard asks about the unconfirmed files before leaving.
    if (unresolved) void navigate(`/pengadaan/${id}?tab=ringkasan&sumber=manual`);
    else exit();
  }
  function requestConfirm() {
    if (!active) return;
    setError("");
    if (conflicts.some((c) => c.items.some((i) => i.id === active.id))) {
      setConflictOpen(true);
      return;
    }
    try {
      validateIntakeDraft(saveConfirms ? { ...active, acknowledged: true } : active);
      if (saveConfirms) void confirmActive();
      else setConfirm(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Periksa data kembali.");
    }
  }
  async function confirmActive() {
    if (!active) return;
    try {
      await commands.confirm(batchId, active.id);
      setConfirm(false);
      setError("");
      const next = data.batches
        .find((b) => b.id === batchId)
        ?.items.find((i) => i.id !== active.id && unfinished(i));
      if (next) setActive(next.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Konfirmasi gagal.");
      setConfirm(false);
      if (commands.conflicts(batchId).length) setConflictOpen(true);
    }
  }
  return {
    batchId,
    commands,
    saveConfirms,
    data,
    batch,
    activeId,
    setActive,
    hashOpen,
    setHashOpen,
    conflictOpen,
    setConflictOpen,
    rejectedOpen,
    setRejectedOpen,
    confirm,
    setConfirm,
    upload,
    unconfirmedSubject,
    error,
    setError,
    pending,
    hashConflicts,
    conflicts,
    publishing,
    blocker,
    active,
    tabs,
    exit,
    back,
    requestConfirm,
    confirmActive,
  };
}
export type A5IntakeReviewModel = ReturnType<typeof useA5IntakeReview>;
