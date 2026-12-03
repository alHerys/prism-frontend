import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useToast } from "../../../../shared/ui/toast-provider";
import { errorMessage } from "../../../../shared/kernel/error-message";
import type { DocumentRecord } from "../../domain/models";
import { SPREADSHEET_NOT_READ } from "../../application/spreadsheet-ports";
import type {
  PreparedSpreadsheet,
  ReadingProgress,
  ReadingWatch,
} from "../../application/spreadsheet-ports";
import { DomainError } from "../../../../shared/kernel/validation";
import type { ReadingSlot } from "../reading/readings";
import { useReadings, useSlotReading } from "../reading/SpreadsheetReadingsProvider";

/** The card's part of a reading that goes on above the pages, while it reads or waits. */
export interface SlotReading {
  status: "READING" | "READY";
  name: string;
  /** The reader's latest news. */
  progress?: ReadingProgress;
  /** When the file went to the reader, in ms: the time left counts from it. */
  startedAt: number;
  /** The chosen table is being uploaded. */
  publishing: boolean;
  /** Lihat: the table choice, or the upload and its review. */
  open: () => void;
  /** Batal: stops the reading; nothing is uploaded. */
  cancel: () => void;
}

/**
 * The OE or Rincian Penawaran upload of one card. Where the reader reports its steps (`steps`)
 * and the readings provider is mounted, the reading belongs to the provider: the card shows its
 * steps, and the reading goes on when the Evaluator leaves the page. Otherwise the card reads the
 * file itself, as the browser runtimes always did.
 */
export function useSpreadsheetImport({
  slot,
  steps = false,
  prepare,
  publish: commit,
  release,
  successMessage,
}: {
  slot: ReadingSlot;
  steps?: boolean;
  prepare: (
    file: File,
    progress: (label: string) => void,
    watch?: ReadingWatch,
  ) => Promise<PreparedSpreadsheet>;
  publish: (pendingId: string, sheetId: string) => Promise<DocumentRecord>;
  release: (id: string) => void;
  successMessage: string;
}) {
  const readings = useReadings();
  const reading = useSlotReading(slot);
  const location = useLocation();
  const local = useLocalImport({ prepare, publish: commit, release, successMessage });
  if (!steps || !readings) return { ...local, reading: undefined };
  // A reading that failed, or whose table could not be uploaded, gives the card back.
  const failed =
    reading?.status === "FAILED" || (reading?.failure && !reading.publishing) ? reading : undefined;
  // Read, but its table could not be uploaded: Coba lagi opens it again, Batalkan forgets it.
  const unsaved = failed?.status === "READY" ? failed : undefined;
  return {
    choice: undefined,
    // The page's own checks of the file, before it goes to the reader.
    busy: reading?.status === "READING" && !reading.sent,
    failure: failed?.failure ?? "",
    progress: "",
    async upload(file: File) {
      if (reading && !failed) return;
      readings.start({
        slot,
        file,
        from: `${location.pathname}${location.search}`,
        prepare,
        publish: commit,
        release,
        successMessage,
      });
    },
    choose: async () => undefined,
    /** Forgets a failed reading; one under way goes on. */
    cancel() {
      if (failed) readings.cancel(failed.id);
    },
    retry: unsaved
      ? () => readings.open(unsaved.id)
      : failed?.status === "FAILED" && failed.retryable
        ? () => readings.retry(failed.id)
        : undefined,
    giveUp: unsaved ? () => readings.cancel(unsaved.id) : undefined,
    reading:
      reading && reading.sent && !failed && reading.status !== "FAILED"
        ? {
            status: reading.status,
            name: reading.name,
            progress: reading.progress,
            startedAt: reading.startedAt,
            publishing: reading.publishing,
            open: () => readings.open(reading.id),
            cancel: () => readings.cancel(reading.id),
          }
        : undefined,
  } satisfies ReturnType<typeof useLocalImport> & { reading?: SlotReading };
}

/** The card reads the file itself and keeps its result until it is used or the card closes. */
function useLocalImport({
  prepare,
  publish: commit,
  release,
  successMessage,
}: {
  prepare: (file: File, progress: (label: string) => void) => Promise<PreparedSpreadsheet>;
  publish: (pendingId: string, sheetId: string) => Promise<DocumentRecord>;
  release: (id: string) => void;
  successMessage: string;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [choice, setChoice] = useState<PreparedSpreadsheet>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [progress, setProgress] = useState("");
  // A file the reader could not read this time, read again on Coba lagi.
  const [retryFile, setRetryFile] = useState<File>();
  const pending = useRef<{ id: string } | undefined>(undefined);
  const mounted = useRef(true);
  const operation = useRef(0);
  const locked = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // This counter identifies asynchronous imports, rather than a DOM ref.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      operation.current++;
      if (pending.current) release(pending.current.id);
    };
  }, [release]);
  function cancel() {
    operation.current++;
    if (pending.current) release(pending.current.id);
    pending.current = undefined;
    setChoice(undefined);
    setFailure("");
    setRetryFile(undefined);
  }
  async function publish(sheetId: string) {
    if (!pending.current) return;
    const document = await commit(pending.current.id, sheetId);
    pending.current = undefined;
    if (mounted.current) {
      setChoice(undefined);
      toast(successMessage);
      void navigate(`/pengadaan/${document.procurementId}/review/${document.id}`);
    }
  }
  async function upload(file: File) {
    if (locked.current) return;
    locked.current = true;
    cancel();
    const token = ++operation.current;
    setBusy(true);
    setFailure("");
    setProgress("Membaca spreadsheet");
    try {
      const result = await prepare(file, (label) => {
        if (mounted.current && operation.current === token) setProgress(label);
      });
      if (!mounted.current || operation.current !== token) {
        release(result.id);
        return;
      }
      pending.current = { id: result.id };
      if (result.sheets.length === 1) await publish(result.sheets[0].id);
      else setChoice(result);
    } catch (error) {
      if (mounted.current && operation.current === token) {
        setFailure(errorMessage(error));
        if (error instanceof DomainError && error.code === SPREADSHEET_NOT_READ) setRetryFile(file);
      }
    } finally {
      locked.current = false;
      if (mounted.current && operation.current === token) {
        setBusy(false);
        setProgress("");
      }
    }
  }
  async function choose(sheetId: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setFailure("");
    try {
      await publish(sheetId);
    } catch (error) {
      if (mounted.current) setFailure(errorMessage(error));
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const retry: (() => void) | undefined = retryFile ? () => void upload(retryFile) : undefined;
  return {
    choice,
    busy,
    failure,
    progress,
    upload,
    choose,
    cancel,
    retry,
    /** Gives up work that failed after the file was read; the card here has none. */
    giveUp: undefined as (() => void) | undefined,
  };
}
