import { useEffect, useMemo, useRef, useState } from "react";
import type { DocumentRecord } from "../../domain/models";
import { reviewExitState } from "../../domain/review";
import type { SpreadsheetEdit } from "../../domain/spreadsheet";
import type { SpreadsheetField, SpreadsheetSheet } from "../../domain/spreadsheet";
import {
  spreadsheetCellKey,
  reviewSpreadsheetDraft,
  visibleSpreadsheetRows,
} from "../../application/spreadsheet/spreadsheet-draft";
import type { SpreadsheetDraft } from "../../application/spreadsheet/spreadsheet-draft";
import { useToast } from "../../../../shared/ui/toast-provider";
import { useDocumentsCommands } from "../binding";
import { useUnsavedReview } from "../common/useUnsavedReview";
import { useUnconfirmedLeave } from "../common/useUnconfirmedLeave";

interface SpreadsheetReviewOptions {
  document: DocumentRecord;
  stored: SpreadsheetSheet | undefined;
  save: (input: {
    documentId: string;
    expectedRevision: number;
    edits: SpreadsheetEdit[];
    acknowledged: boolean;
  }) => Promise<unknown>;
  onBack: () => void;
  successMessage: string;
}
export function useSpreadsheetReview({
  document,
  stored,
  save: persist,
  onBack,
  successMessage,
}: SpreadsheetReviewOptions) {
  const toast = useToast();
  const commands = useDocumentsCommands();
  const [editingSource, setEditingSource] = useState<{
    sheet: SpreadsheetSheet;
    revision: number;
  }>();
  const baseline = editingSource?.sheet ?? stored;
  const archived = !!(document.removedAt || document.supersededBy);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<SpreadsheetDraft>({});
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [exit, setExit] = useState<"back" | "mode" | (() => void)>();
  const [attention, setAttention] = useState<{
    rowId: string;
    field: SpreadsheetField;
    token: number;
    before?: string;
  }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  const afterClean = useRef<(() => void) | undefined>(undefined);
  const assessment = useMemo(
    () =>
      baseline
        ? reviewSpreadsheetDraft(baseline, draft)
        : { edits: [], issues: [], dirty: false, changed: new Set<string>() },
    [baseline, draft],
  );
  const dirty = assessment.dirty;
  const unconfirmed = !archived && reviewExitState(document) !== "settled";
  // Read when an exit finishes: a save on the way out has confirmed the document by then.
  const awaiting = useRef(unconfirmed);
  awaiting.current = unconfirmed;
  const { blocker, release } = useUnsavedReview(dirty, { unconfirmed, search: true });
  // Unsaved cells are asked about first; the upload question follows once they are settled.
  const upload = useUnconfirmedLeave({
    active: unconfirmed && !dirty,
    blocker,
    release,
    discard: () => commands.discardUpload(document),
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty && !busy && afterClean.current) {
      const action = afterClean.current;
      afterClean.current = undefined;
      action();
    }
  }, [dirty, busy]);
  const rows = useMemo(
    () => (baseline ? visibleSpreadsheetRows(baseline.rows, query, draft) : []),
    [baseline, query, draft],
  );
  const back = onBack;
  function requestExit(target: "back" | "mode" | (() => void)) {
    if (busy) return;
    if (dirty) setExit(() => target);
    else if (target === "back") back();
    else if (typeof target === "function") target();
    else {
      setDraft({});
      setEditingSource(undefined);
      setEdit(false);
      setFailure("");
    }
  }
  function enterEdit() {
    if (!stored || archived || busy) return;
    setEditingSource({ sheet: stored, revision: document.revision });
    setEdit(true);
  }
  function continueEditing() {
    setExit(undefined);
    if (blocker.state === "blocked") blocker.reset();
  }
  function finishExit() {
    setExit(undefined);
    if (blocker.state === "blocked") {
      // Still unconfirmed: the blocked navigation now waits on draft or discard.
      if (!awaiting.current) blocker.proceed();
    } else if (exit === "back") back();
    else if (typeof exit === "function") exit();
  }
  function discard() {
    afterClean.current = finishExit;
    setDraft({});
    setEditingSource(undefined);
    setEdit(false);
    setFailure("");
  }
  function change(rowId: string, field: SpreadsheetField, value: string | undefined) {
    setDraft((previous) => {
      const next = { ...previous };
      const key = spreadsheetCellKey(rowId, field);
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
    setFailure("");
  }
  async function save(leave = false) {
    if (lock.current || !baseline) return;
    const first = assessment.issues[0];
    if (first) {
      if (!editingSource) setEditingSource({ sheet: baseline, revision: document.revision });
      setFailure(first.message);
      setEdit(true);
      setQuery("");
      continueEditing();
      setAttention((previous) => ({
        rowId: first.rowId,
        field: first.field,
        token: (previous?.token ?? 0) + 1,
        before: draft[spreadsheetCellKey(first.rowId, first.field)],
      }));
      return;
    }
    if (archived) {
      setFailure("Dokumen ini sudah dihapus atau diganti.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setFailure("");
    try {
      await persist({
        documentId: document.id,
        expectedRevision: editingSource?.revision ?? document.revision,
        edits: assessment.edits,
        acknowledged: true,
      });
      if (!mounted.current) return;
      awaiting.current = false;
      if (leave) afterClean.current = finishExit;
      setDraft({});
      setEditingSource(undefined);
      setEdit(false);
      toast(successMessage);
    } catch (error) {
      if (mounted.current)
        setFailure(error instanceof Error ? error.message : "Spreadsheet belum dapat disimpan.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** Confirms the table as it stands; leaving no longer does it. */
  async function confirm() {
    if (lock.current || dirty || archived) return;
    lock.current = true;
    setBusy(true);
    setFailure("");
    try {
      await persist({
        documentId: document.id,
        expectedRevision: document.revision,
        edits: [],
        acknowledged: true,
      });
      if (!mounted.current) return;
      release();
      toast("Data terkonfirmasi dan siap dievaluasi.");
      back();
    } catch (error) {
      if (mounted.current)
        setFailure(error instanceof Error ? error.message : "Konfirmasi belum berhasil.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return {
    baseline,
    archived,
    unconfirmed,
    upload,
    confirm,
    release,
    edit,
    enterEdit,
    draft,
    query,
    setQuery,
    rows,
    busy,
    failure,
    dirty,
    changed: assessment.changed,
    issues: assessment.issues,
    attention,
    dialogOpen: exit !== undefined || (dirty && blocker.state === "blocked"),
    requestExit,
    continueEditing,
    discard,
    save,
    change,
  };
}
export type SpreadsheetReviewModel = ReturnType<typeof useSpreadsheetReview>;
