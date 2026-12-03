import type { BankPageModel } from "./view-models";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { matchFungsi } from "../../../shared/kernel/fungsi";
import { DomainError } from "../../../shared/kernel/validation";
import { SPREADSHEET_NOT_READ } from "../../documents/application/ports";
import type { DocumentRecord } from "../../documents/domain/models";
import { historicalLibrary } from "./bank-overview";
import { workspaceChoices, workspaceCounts } from "./oe-workspace-overview";
import { useHistoricalPricesCommands, useHistoricalPricesData } from "./binding";
import { useWorkspacePreferences } from "../../../shared/ui/workspace-preferences";

const NO_SUBSCRIPTION = () => () => undefined;

export function useBankPage(): BankPageModel {
  const { shouldNotify } = useWorkspacePreferences();
  const service = useHistoricalPricesCommands();
  const state = useHistoricalPricesData();
  const [showUpload, setShowUploadValue] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [functionName, setFunctionName] = useState("");
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState("");
  const [uploaded, setUploaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  // A file the server could not read this time, read again on Coba lagi.
  const [retryFile, setRetryFile] = useState<File>();
  const draft = state.documents.find((d) => d.id === draftId);
  const library = useMemo(() => historicalLibrary(state.documents), [state.documents]);
  const workspace = useMemo(() => workspaceCounts(workspaceChoices(state)), [state]);
  const folder = service.folder;
  const folderState = useSyncExternalStore(folder?.subscribe ?? NO_SUBSCRIPTION, () =>
    folder?.getSnapshot(),
  );
  const takingFolder = folderState?.phase === "ready" && Boolean(folderState.taking);
  // Leaving the page stops a check and forgets the link, like closing the dialog.
  useEffect(() => () => folder?.reset(), [folder]);
  const setShowUpload = (open: boolean) => {
    // A file being read, or the files of a folder being taken, keep the dialog open.
    if (busy || takingFolder) return;
    // The link is not kept: a closed dialog stops its check and forgets it.
    if (!open) folder?.reset();
    setShowUploadValue(open);
    setUploaded(false);
    setError("");
    setRetryFile(undefined);
  };
  const openUpload = () => {
    setShowUpload(true);
    setNotice("");
  };
  const continueDraft = (document: DocumentRecord) => {
    // Only a name that is exactly one of the fixed Fungsi is taken over; otherwise the Evaluator picks.
    setFunctionName(matchFungsi(document.functionName) ?? "");
    setPeriod(document.period ?? "");
    setDraftId(document.id);
    setError("");
  };
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Proses belum berhasil. Silakan coba kembali.");
    } finally {
      setBusy("");
    }
  };
  const upload = async (file?: File) => {
    if (!file) return;
    setRetryFile(undefined);
    await run("Membaca dokumen", async () => {
      const record = await service.uploadHistorical(file, setBusy).catch((e: unknown) => {
        if (e instanceof DomainError && e.code === SPREADSHEET_NOT_READ) setRetryFile(file);
        throw e;
      });
      setDraftId(record.id);
      setPeriod(record.period ?? "");
      setFunctionName(matchFungsi(record.functionName) ?? "");
      setUploaded(true);
      // The link is not kept once the dialog closes.
      folder?.reset();
      setShowUploadValue(false);
      setNotice("Dokumen selesai dibaca. Periksa metadata dan sumber sebelum publikasi.");
    });
  };
  const saveDraft = async () => {
    if (!draft) return;
    await run("Menyimpan perubahan", async () => {
      await service.setHistoricalMetadata(draft.id, { functionName, period }, draft.revision);
      setNotice("Metadata tersimpan. Konfirmasi dokumen sebelum publikasi.");
    });
  };
  const confirmDraft = async () => {
    if (!draft) return;
    await run("Mengonfirmasi dokumen", async () => {
      await service.confirmDocument(draft.id, draft.revision, true);
      setNotice("Dokumen terkonfirmasi dan siap dipublikasikan.");
    });
  };
  const publishDraft = async () => {
    if (!draft) return;
    await run("Mempublikasikan dokumen", async () => {
      await service.publishHistory(draft.id, draft.revision);
      setNotice(shouldNotify("publication") ? "Dokumen telah ditambahkan ke Bank Data OE." : "");
      setDraftId("");
    });
  };
  const takeFolder = (records: DocumentRecord[]) => {
    setShowUploadValue(false);
    setUploaded(false);
    setError("");
    setNotice(`${records.length} Draft OE Historis ditambahkan.`);
  };
  const maxBytes = service.historicalMaxBytes;
  return {
    state,
    uploadLimit: maxBytes
      ? `XLSX, XLSM, XLS · maks. ${maxBytes / (1024 * 1024)} MiB`
      : "XLSX · maksimal 10 MiB",
    folder,
    takingFolder,
    takeFolder,
    library,
    workspace,
    openUpload,
    continueDraft,
    showUpload,
    setShowUpload,
    functionName,
    setFunctionName,
    period,
    setPeriod,
    busy,
    notice,
    error,
    draft,
    upload,
    retry: retryFile ? () => void upload(retryFile) : undefined,
    uploaded,
    saveDraft,
    confirmDraft,
    publishDraft,
  };
}
