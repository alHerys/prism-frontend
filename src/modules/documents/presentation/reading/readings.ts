import type {
  PreparedSpreadsheet,
  ReadingProgress,
  ReadingWatch,
} from "../../application/spreadsheet-ports";
import { SPREADSHEET_NOT_READ } from "../../application/spreadsheet-ports";
import type { DocumentRecord } from "../../domain/models";
import { DomainError } from "../../../../shared/kernel/validation";
import { errorMessage } from "../../../../shared/kernel/error-message";

/** Where a reading belongs: the OE of a Pengadaan, or the Rincian Penawaran of one Vendor. */
export interface ReadingSlot {
  kind: "OE" | "OFFER";
  procurementId: string;
  vendorId?: string;
}

/** What the upload card hands over when the Evaluator picks a file. */
export interface ReadingTask {
  slot: ReadingSlot;
  file: File;
  /** The page the file was picked on, where the notification's Lihat leads. */
  from: string;
  prepare(
    file: File,
    progress: (label: string) => void,
    watch: ReadingWatch,
  ): Promise<PreparedSpreadsheet>;
  publish(pendingId: string, sheetId: string): Promise<DocumentRecord>;
  release(pendingId: string): void;
  successMessage: string;
}

/** A reading as the pages show it. */
export interface Reading {
  id: string;
  slot: ReadingSlot;
  name: string;
  from: string;
  status: "READING" | "READY" | "FAILED";
  /** The file passed the page's own checks and went to the reader: the card shows its steps. */
  sent: boolean;
  /** When this reading was sent, in ms. */
  startedAt: number;
  progress?: ReadingProgress;
  prepared?: PreparedSpreadsheet;
  /** Lihat offered the detail tables of a finished reading to choose from. */
  choosing: boolean;
  publishing: boolean;
  failure: string;
  /** Coba lagi reads the same file again. */
  retryable: boolean;
}

/** What the store asks of the pages around it. */
export interface ReadingHost {
  /** A reading finished; the Evaluator may open it. */
  ready(reading: Reading): void;
  /** A reading that went to the reader failed. */
  failed(reading: Reading): void;
  /** The chosen table was uploaded; its review opens. */
  published(document: DocumentRecord, message: string): void;
}

export const sameSlot = (a: ReadingSlot, b: ReadingSlot) =>
  a.kind === b.kind && a.procurementId === b.procurementId && a.vendorId === b.vendorId;

/** Steps never go back: a request sent again after a lost connection hears OPEN once more. */
const RANK: Record<ReadingProgress["step"], number> = { OPEN: 0, STORED: 1, READ: 1, CHECK: 2 };
function later(shown: ReadingProgress | undefined, news: ReadingProgress) {
  if (!shown) return news;
  if (RANK[news.step] < RANK[shown.step]) return shown;
  if (news.step === "READ" && shown.step === "READ" && news.done < shown.done) return shown;
  return news;
}

/**
 * The OE and Rincian Penawaran readings of this tab, one per slot. A reading belongs to the
 * store, not to the card that started it, so it goes on while the Evaluator works elsewhere; it
 * ends when its table is uploaded, when it is cancelled, or when the store is closed (the
 * signed-in pages unmount). Nothing is kept across a reload.
 */
export function createReadings(host: ReadingHost, now: () => number = Date.now) {
  let readings: readonly Reading[] = [];
  let sequence = 0;
  // Ids differ from those of an earlier load of the tab, which its history may still name.
  const load = now().toString(36);
  const listeners = new Set<() => void>();
  const tasks = new Map<string, { task: ReadingTask; controller: AbortController }>();

  const find = (id: string) => readings.find((reading) => reading.id === id);
  function set(id: string, change: Partial<Reading>) {
    readings = readings.map((reading) => (reading.id === id ? { ...reading, ...change } : reading));
    for (const listener of listeners) listener();
  }
  function remove(id: string) {
    const held = tasks.get(id);
    tasks.delete(id);
    held?.controller.abort();
    const reading = find(id);
    // A table being uploaded belongs to the upload now.
    if (held && reading?.prepared && !reading.publishing) held.task.release(reading.prepared.id);
    readings = readings.filter((reading) => reading.id !== id);
    for (const listener of listeners) listener();
  }

  async function run(id: string) {
    const held = tasks.get(id);
    if (!held) return;
    const controller = new AbortController();
    held.controller = controller;
    const { task } = held;
    const current = () => tasks.get(id)?.controller === controller;
    set(id, {
      status: "READING",
      sent: false,
      failure: "",
      retryable: false,
      progress: undefined,
      prepared: undefined,
      startedAt: now(),
    });
    try {
      const prepared = await task.prepare(
        task.file,
        () => {
          const reading = find(id);
          if (!current() || !reading || reading.sent) return;
          set(id, { sent: true, startedAt: now() });
        },
        {
          signal: controller.signal,
          onProgress: (news) => {
            if (current()) set(id, { progress: later(find(id)?.progress, news) });
          },
        },
      );
      if (!current()) {
        task.release(prepared.id);
        return;
      }
      set(id, { status: "READY", prepared });
      host.ready(find(id)!);
    } catch (error) {
      if (!current()) return;
      set(id, {
        status: "FAILED",
        failure: errorMessage(error),
        retryable: error instanceof DomainError && error.code === SPREADSHEET_NOT_READ,
      });
      const reading = find(id)!;
      // A file refused before it was sent is shown where it was picked.
      if (reading.sent) host.failed(reading);
    }
  }

  /** Uploads the chosen table of a finished reading; its review then opens. */
  async function publish(id: string, sheetId: string) {
    const reading = find(id);
    const held = tasks.get(id);
    if (!reading?.prepared || reading.publishing || !held) return;
    set(id, { publishing: true, failure: "" });
    try {
      const document = await held.task.publish(reading.prepared.id, sheetId);
      if (!tasks.has(id)) return;
      // The upload took the file: nothing is left to release.
      tasks.delete(id);
      readings = readings.filter((r) => r.id !== id);
      for (const listener of listeners) listener();
      host.published(document, held.task.successMessage);
    } catch (error) {
      // The card shows why, with Coba lagi.
      if (tasks.has(id))
        set(id, { publishing: false, choosing: false, failure: errorMessage(error) });
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => readings,
    /** Reads a file for its slot, in place of the slot's earlier reading. */
    start(task: ReadingTask) {
      for (const reading of readings) if (sameSlot(reading.slot, task.slot)) remove(reading.id);
      const id = `reading-${load}-${++sequence}`;
      readings = [
        ...readings,
        {
          id,
          slot: { ...task.slot },
          name: task.file.name,
          from: task.from,
          status: "READING",
          sent: false,
          startedAt: now(),
          choosing: false,
          publishing: false,
          failure: "",
          retryable: false,
        },
      ];
      tasks.set(id, { task, controller: new AbortController() });
      void run(id);
      return id;
    },
    /** Reads the same file again after a reading that failed. */
    retry(id: string) {
      if (find(id)?.status === "FAILED") void run(id);
    },
    /** Stops a reading in the browser and forgets it; nothing is uploaded. */
    cancel(id: string) {
      if (find(id)) remove(id);
    },
    publish,
    /** Lihat: one detail table is uploaded at once; several are offered to choose from first. */
    open(id: string) {
      const reading = find(id);
      if (reading?.status !== "READY" || !reading.prepared || reading.publishing) return;
      const { sheets } = reading.prepared;
      if (sheets.length === 1) void publish(id, sheets[0].id);
      else set(id, { choosing: true, failure: "" });
    },
    /** Stops every reading; the store is no longer used. */
    close() {
      for (const reading of readings) remove(reading.id);
    },
  };
}
export type Readings = ReturnType<typeof createReadings>;
