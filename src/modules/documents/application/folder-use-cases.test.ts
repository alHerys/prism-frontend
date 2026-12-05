import { describe, expect, it, vi } from "vitest";
import { createFolderIntakeUseCases } from "./folder-use-cases";
import { createFolderCheckStore } from "../../../infrastructure/local/documents/folder-check-store";
import { createDriveBatchStore } from "../../../infrastructure/local/documents/drive-batch-store";
import type {
  DriveFolderPort,
  FolderCheckRequest,
  FolderReadRequest,
  FolderTakeRequest,
} from "./folder-ports";
import type { IntakeAssets } from "./intake-ports";
import type {
  FolderCheck,
  FolderReadProgress,
  FolderFile,
  FolderListAnswer,
  FolderListing,
  ReadyFolderCheck,
} from "../domain/folder";
import type { IntakeSource } from "../domain/intake";

const LINK = "https://drive.google.com/drive/folders/contoh";
/** The folder of a check as listed before reading: every file chosen. */
const listingOf = (check: ReadyFolderCheck): FolderListing => ({
  status: "LISTED",
  checkId: check.checkId,
  folder: check.folder,
  usedBy: check.usedBy,
  items: check.files.map((file) => ({
    id: file.id,
    name: file.name,
    format: file.format,
    readable: true,
    chosen: true,
  })),
});
const ready = (patch: Partial<ReadyFolderCheck> = {}): ReadyFolderCheck => ({
  status: "READY",
  checkId: "check-1",
  folder: { id: "contoh", name: "Pengadaan Contoh", url: LINK },
  usedBy: [],
  files: [
    {
      id: "file-1",
      name: "OE.xlsx",
      format: "XLSX",
      byteSize: 1000,
      version: "1",
      role: "OE",
      vendorName: null,
      problem: null,
      alreadyPresent: false,
      sourceUrl: "/files/OE.xlsx",
      sheets: ["Rincian OE"],
    },
  ],
  ...patch,
});

function setup() {
  const store = createFolderCheckStore();
  const batches = createDriveBatchStore();
  const takes: {
    request: FolderTakeRequest;
    resolve: (taken: { batchId: string }) => void;
    reject: (error: Error) => void;
  }[] = [];
  const unreadable = new Set<string>();
  let prepared = 0;
  const assets: Pick<IntakeAssets, "prepare" | "release"> = {
    prepare: vi.fn(async (file) => {
      if (unreadable.has(file.name)) throw new Error("Berkas bukan PDF yang valid.");
      const id = `source-${++prepared}`;
      return {
        id,
        name: file.name,
        path: `blob:${id}`,
        sha256: `sha-${file.name}`,
      } as IntakeSource;
    }),
    release: vi.fn(),
  };
  /** Each listing of a folder. */
  const calls: {
    request: FolderCheckRequest;
    requestId: string;
    resolve: (answer: FolderListAnswer) => void;
    reject: (error: Error) => void;
  }[] = [];
  /** Each reading of chosen files. */
  const reads: {
    request: FolderReadRequest;
    requestId: string;
    progress?: (progress: FolderReadProgress) => void;
    resolve: (check: FolderCheck) => void;
    reject: (error: Error) => void;
  }[] = [];
  const drive: DriveFolderPort = {
    list: vi.fn(
      (request, requestId) =>
        new Promise<FolderListAnswer>((resolve, reject) => {
          calls.push({ request, requestId, resolve, reject });
        }),
    ),
    read: vi.fn(
      (request, requestId, progress) =>
        new Promise<FolderCheck>((resolve, reject) => {
          reads.push({ request, requestId, progress, resolve, reject });
        }),
    ),
    cancel: vi.fn(),
    drop: vi.fn(),
    take: vi.fn(
      (request) =>
        new Promise<{ batchId: string }>((resolve, reject) => {
          takes.push({ request, resolve, reject });
        }),
    ),
    source: vi.fn(async (file: FolderFile) => ({
      name: file.name,
      size: 100,
      arrayBuffer: async () => new ArrayBuffer(100),
    })),
  };
  const clock = { now: new Date("2026-11-19T03:12:00.000Z") };
  const commands = createFolderIntakeUseCases({
    store,
    drive,
    batches,
    assets,
    now: () => clock.now,
  });
  const state = (procurementId = "proc") =>
    store.getSnapshot().checks.find((check) => check.procurementId === procurementId);
  const linked = (procurementId = "proc") =>
    store.getSnapshot().links.find((link) => link.procurementId === procurementId);
  /**
   * Answers listing `index` with the files of `check` (all chosen) and, once chosen, reads them all
   * and answers with `check`. A failure answers the listing. `listed` is the check or recheck.
   */
  async function answer(
    index: number,
    check: FolderCheck,
    listed: Promise<void>,
    procurementId = "proc",
  ) {
    if (check.status === "FAILED") {
      calls[index].resolve(check);
      await listed;
      return;
    }
    calls[index].resolve(listingOf(check));
    await listed;
    if (state(procurementId)?.phase !== "choosing" || !check.files.length) return;
    const reading = commands.read(
      procurementId,
      check.files.map((file) => file.id),
    );
    reads[reads.length - 1].resolve(check);
    await reading;
  }
  return {
    reads,
    answer,
    store,
    batches,
    drive,
    assets,
    unreadable,
    calls,
    takes,
    commands,
    state,
    linked,
    clock,
  };
}

describe("checking a Folder Pengadaan", () => {
  it("lists the folder first, reads only the chosen files, then shows what to take", async () => {
    const s = setup();
    s.commands.edit("proc", `  ${LINK}  `);
    const checking = s.commands.check("proc");
    expect(s.state()).toMatchObject({ phase: "checking", link: `  ${LINK}  ` });
    expect(s.calls[0].request).toEqual({ procurementId: "proc", link: LINK, sinceTakeId: null });
    const listing: FolderListing = {
      ...listingOf(ready()),
      items: [
        { id: "file-1", name: "OE.xlsx", format: "XLSX", readable: true, chosen: true },
        { id: "file-2", name: "Catatan.xlsx", format: "XLSX", readable: true, chosen: true },
        { id: "sub", name: "Arsip", format: "FOLDER", readable: false, chosen: false },
      ],
    };
    s.calls[0].resolve(listing);
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: `  ${LINK}  `,
      phase: "choosing",
      listing,
    });
    expect(s.drive.read).not.toHaveBeenCalled();
    // A subfolder is never read, whatever is asked.
    const reading = s.commands.read("proc", ["sub", "file-1"]);
    expect(s.reads[0].request).toEqual({
      procurementId: "proc",
      checkId: "check-1",
      fileIds: ["file-1"],
    });
    expect(s.state()).toMatchObject({ phase: "reading", fileIds: ["file-1"] });
    s.reads[0].resolve(ready());
    await reading;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: `  ${LINK}  `,
      phase: "ready",
      check: ready(),
      listing,
    });
  });

  it("reads nothing when nothing is chosen, and Batal on the choice drops the check", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(listingOf(ready()));
    await checking;
    await s.commands.read("proc", []);
    expect(s.drive.read).not.toHaveBeenCalled();
    s.commands.cancel("proc");
    expect(s.drive.drop).toHaveBeenCalledWith("proc", "check-1");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("reads only a failed file again on Coba lagi, and keeps the result when that fails", async () => {
    const s = setup();
    const failing = ready({
      files: [
        { ...ready().files[0] },
        { ...ready().files[0], id: "file-2", name: "Gagal.xlsx", notRead: true },
      ],
    });
    const readyState = (check: ReadyFolderCheck) => ({
      procurementId: "proc",
      link: LINK,
      phase: "ready",
      check,
      listing: listingOf(failing),
    });
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    await s.answer(0, failing, checking);
    // A file that was read is not read again.
    await s.commands.retry("proc", ["file-1"]);
    expect(s.reads).toHaveLength(1);
    const retrying = s.commands.retry("proc", ["file-1", "file-2"]);
    expect(s.reads[1].request).toEqual({
      procurementId: "proc",
      checkId: "check-1",
      fileIds: ["file-2"],
    });
    expect(s.state()).toMatchObject({ phase: "reading", fileIds: ["file-2"] });
    s.reads[1].reject(new Error("Failed to fetch"));
    await retrying;
    expect(s.state()).toEqual(readyState(failing));
    // Batal on Coba lagi stops that reading only.
    void s.commands.retry("proc", ["file-2"]);
    s.commands.cancel("proc");
    expect(s.drive.cancel).toHaveBeenCalledWith(s.reads[2].requestId);
    expect(s.state()).toEqual(readyState(failing));
    const again = s.commands.retry("proc", ["file-2"]);
    s.reads[3].resolve(ready());
    await again;
    expect(s.state()).toEqual(readyState(ready()));
  });

  it("shows the progress of each chosen file once it is known", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(listingOf(ready()));
    await checking;
    void s.commands.read("proc", ["file-1"]);
    expect(s.state()).toMatchObject({ phase: "reading", startedAt: s.clock.now.getTime() });
    const progress: FolderReadProgress = {
      read: 0,
      total: 1,
      files: [
        {
          id: "file-1",
          name: "OE.xlsx",
          state: "READING",
          step: "OPEN",
          done: 0,
          parts: 2,
          seconds: 9,
        },
      ],
    };
    s.reads[0].progress?.(progress);
    expect(s.state()).toMatchObject({ phase: "reading", progress });
  });

  it.each([
    "NOT_A_DRIVE_LINK",
    "FILE_NOT_FOLDER",
    "NO_FOLDER_IN_LINK",
    "FOLDER_NOT_ACCESSIBLE",
    "FOLDER_TRASHED",
    "CONTENT_NOT_LISTABLE",
    "ADMIN_RESTRICTED",
    "FOLDER_EMPTY",
    "DRIVE_BUSY",
    "CHECK_INTERRUPTED",
  ] as const)("keeps the link and reports %s", async (errorCode) => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    await s.answer(0, { status: "FAILED", errorCode }, checking);
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "failed",
      error: errorCode,
    });
  });

  it("cancels a running check without an error and ignores its late answer", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.commands.cancel("proc");
    expect(s.drive.cancel).toHaveBeenCalledWith(s.calls[0].requestId);
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
    await s.answer(0, ready(), checking);
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
    // The same while the chosen files are read.
    const again = s.commands.check("proc");
    s.calls[1].resolve(listingOf(ready()));
    await again;
    const reading = s.commands.read("proc", ["file-1"]);
    s.reads[0].progress?.({ read: 0, total: 1 });
    s.commands.cancel("proc");
    expect(s.drive.cancel).toHaveBeenCalledWith(s.reads[0].requestId);
    s.reads[0].progress?.({ read: 1, total: 1 });
    s.reads[0].resolve(ready());
    await reading;
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("lets a new check replace a cancelled one", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const first = s.commands.check("proc");
    s.commands.cancel("proc");
    const second = s.commands.check("proc");
    expect(s.calls[1].requestId).not.toBe(s.calls[0].requestId);
    s.calls[0].reject(new Error("Dibatalkan"));
    await first;
    expect(s.state()).toMatchObject({ phase: "checking" });
    await s.answer(1, { status: "FAILED", errorCode: "FOLDER_TRASHED" }, second);
    expect(s.state()).toMatchObject({ phase: "failed", error: "FOLDER_TRASHED" });
  });

  it("does not check without a link", async () => {
    const s = setup();
    await s.commands.check("proc");
    s.commands.edit("proc", "   ");
    await s.commands.check("proc");
    expect(s.drive.list).not.toHaveBeenCalled();
    expect(s.state()).toEqual({ procurementId: "proc", link: "   ", phase: "idle" });
  });

  it("warns before choosing files of a folder another Pengadaan uses", async () => {
    const s = setup();
    const used = listingOf(
      ready({ usedBy: [{ procurementId: "proc-lain", name: "Perbaikan Dermaga" }] }),
    );
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(used);
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "in-use",
      listing: used,
    });
    expect(s.drive.read).not.toHaveBeenCalled();
    s.commands.keep("proc");
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "choosing",
      listing: used,
    });
  });

  it("drops a folder another Pengadaan uses on Batal, keeping the link", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    await s.answer(
      0,
      ready({ usedBy: [{ procurementId: "proc-lain", name: "Dermaga" }] }),
      checking,
    );
    s.commands.discard("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("does not warn about the Pengadaan being checked", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    await s.answer(
      0,
      ready({ usedBy: [{ procurementId: "proc", name: "Pengadaan ini" }] }),
      checking,
    );
    expect(s.state()).toMatchObject({ phase: "ready", check: { usedBy: [] } });
  });

  it("drops the result when the preview closes", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    await s.answer(0, ready(), checking);
    s.commands.discard("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("reports a lost connection or an unreadable answer as an interrupted check", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].reject(new Error("Failed to fetch"));
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "failed",
      error: "CHECK_INTERRUPTED",
    });
  });

  it("checks the same link again after a failure, for each Pengadaan on its own", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    s.commands.edit("proc-lain", "folder lain");
    const first = s.commands.check("proc");
    await s.answer(0, { status: "FAILED", errorCode: "DRIVE_BUSY" }, first);
    const retry = s.commands.check("proc");
    expect(s.calls[1].request.link).toBe(LINK);
    await s.answer(1, ready(), retry);
    expect(s.state()).toMatchObject({ phase: "ready" });
    expect(s.state("proc-lain")).toEqual({
      procurementId: "proc-lain",
      link: "folder lain",
      phase: "idle",
    });
  });

  it("drops the error once the link changes", async () => {
    const s = setup();
    s.commands.edit("proc", "folder pengadaan");
    const checking = s.commands.check("proc");
    await s.answer(0, { status: "FAILED", errorCode: "NOT_A_DRIVE_LINK" }, checking);
    s.commands.edit("proc", LINK);
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("keeps the checked link while the check runs", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.commands.edit("proc", "lain");
    expect(s.state()).toMatchObject({ phase: "checking", link: LINK });
    await s.answer(0, ready(), checking);
    expect(s.state()).toMatchObject({ phase: "ready", link: LINK });
  });
});

const candidate = {
  vendorName: "PT Arus Contoh",
  values: { hpb: "1000", hpj: "300", knb: "", tkdn_barang: "0.4", tkdn_jasa: "0.3" },
  sources: [],
  warnings: [],
};
function folderFile(id: string, patch: Partial<FolderFile>): FolderFile {
  return {
    id,
    name: `${id}.pdf`,
    format: "PDF",
    byteSize: 100,
    version: "1",
    role: "FORM_A5",
    vendorName: null,
    problem: null,
    alreadyPresent: false,
    sourceUrl: `/files/${id}`,
    ...patch,
  };
}
const oe = (id: string) =>
  folderFile(id, { name: `${id}.xlsx`, format: "XLSX", role: "OE", sheets: ["Rekap", "Rincian"] });
const formA5 = (id: string, vendorName: string, patch: Partial<FolderFile> = {}) =>
  folderFile(id, { vendorName, formA5: { ...candidate, vendorName }, ...patch });
const offer = (id: string, vendorName: string) =>
  folderFile(id, {
    name: `${id}.xlsx`,
    format: "XLSX",
    role: "VENDOR_BID",
    vendorName,
    sheets: ["BOQ"],
  });

/** Checks the link and leaves the preview open for these files. */
async function previewOf(s: ReturnType<typeof setup>, files: FolderFile[]) {
  s.commands.edit("proc", LINK);
  const checking = s.commands.check("proc");
  await s.answer(0, ready({ files }), checking);
}

describe("taking the files of a Folder Pengadaan", () => {
  it("opens one review batch with the files the preview takes, in preview order", async () => {
    const s = setup();
    await previewOf(s, [
      offer("rp-arus", "PT Arus Contoh"),
      oe("oe-1"),
      formA5("a5-bayu", "CV Bayu Contoh"),
      oe("oe-2"),
      formA5("a5-arus", "pt arus contoh"),
      offer("rp-tanpa-nama", ""),
      formA5("a5-lama", "PT Lama", { alreadyPresent: true }),
      folderFile("foto", { role: "OTHER", format: "OTHER", problem: "UNSUPPORTED_FORMAT" }),
    ]);
    const taking = s.commands.take("proc", "oe-2");
    expect(s.state()).toMatchObject({ phase: "ready", taking: true });
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    expect(s.takes[0].request).toEqual({ checkId: "check-1", oeFileId: "oe-2" });
    s.takes[0].resolve({ batchId: "batch-1" });
    expect(await taking).toBe("batch-1");
    const [batch] = s.batches.getSnapshot().batches;
    expect(batch).toMatchObject({ id: "batch-1", procurementId: "proc", folder: { id: "contoh" } });
    expect(batch.items.map((item) => [item.kind, item.id, item.vendor])).toEqual([
      ["OE", "oe-2", undefined],
      ["FORM_A5", "a5-arus", "PT Arus Contoh"],
      ["OFFER", "rp-arus", "PT Arus Contoh"],
      ["FORM_A5", "a5-bayu", "CV Bayu Contoh"],
    ]);
    expect(s.state()).toBeUndefined();
  });

  it("leaves a file that could not be read out, so it can be read again later", async () => {
    const s = setup();
    await previewOf(s, [
      { ...oe("oe-gagal"), notRead: true },
      formA5("a5-arus", "PT Arus Contoh"),
      { ...offer("rp-arus", "PT Arus Contoh"), notRead: true },
    ]);
    const taking = s.commands.take("proc", null);
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    expect(s.takes[0].request).toEqual({ checkId: "check-1", oeFileId: null });
    s.takes[0].resolve({ batchId: "batch-1" });
    expect(await taking).toBe("batch-1");
    const [batch] = s.batches.getSnapshot().batches;
    expect(batch.items.map((item) => [item.kind, item.id])).toEqual([["FORM_A5", "a5-arus"]]);
    expect(s.linked()?.taken).toEqual(["a5-arus"]);
  });

  it("leaves the folder's OE out when the Pengadaan already has one", async () => {
    const s = setup();
    await previewOf(s, [oe("oe-1"), formA5("a5-arus", "PT Arus Contoh")]);
    const taking = s.commands.take("proc", "oe-1", true);
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    expect(s.takes[0].request).toEqual({ checkId: "check-1", oeFileId: null });
    s.takes[0].resolve({ batchId: "batch-1" });
    expect(await taking).toBe("batch-1");
    const [batch] = s.batches.getSnapshot().batches;
    expect(batch.items.map((item) => [item.kind, item.id])).toEqual([["FORM_A5", "a5-arus"]]);
    expect(s.linked()?.taken).toEqual(["a5-arus"]);
  });

  it("keeps nothing when the pengambilan fails, and takes again on Coba lagi", async () => {
    const s = setup();
    const files = [oe("oe-1"), formA5("a5-arus", "PT Arus Contoh"), offer("rp-arus", "PT Arus")];
    await previewOf(s, files);
    const taking = s.commands.take("proc", null);
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].reject(new Error("Gagal menyimpan"));
    expect(await taking).toBeUndefined();
    expect(s.batches.getSnapshot().batches).toEqual([]);
    expect(s.assets.release).toHaveBeenCalledWith("source-1");
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "ready",
      check: ready({ files }),
      takeFailed: true,
    });
    const retry = s.commands.take("proc", null);
    expect(s.state()).toMatchObject({ phase: "ready", taking: true });
    expect(s.state()).not.toHaveProperty("takeFailed");
    await vi.waitFor(() => expect(s.takes).toHaveLength(2));
    s.takes[1].resolve({ batchId: "batch-2" });
    expect(await retry).toBe("batch-2");
    expect(s.batches.getSnapshot().batches.map((batch) => batch.id)).toEqual(["batch-2"]);
  });

  it("keeps nothing when a Form A5 cannot be kept", async () => {
    const s = setup();
    await previewOf(s, [formA5("a5-arus", "PT Arus Contoh"), formA5("a5-bayu", "CV Bayu")]);
    s.unreadable.add("a5-bayu.pdf");
    expect(await s.commands.take("proc", null)).toBeUndefined();
    expect(s.drive.take).not.toHaveBeenCalled();
    expect(s.assets.release).toHaveBeenCalledWith("source-1");
    expect(s.batches.getSnapshot().batches).toEqual([]);
    expect(s.state()).toMatchObject({ phase: "ready", takeFailed: true });
  });

  it("takes once at a time and keeps the files when the page is left meanwhile", async () => {
    const s = setup();
    await previewOf(s, [oe("oe-1")]);
    const taking = s.commands.take("proc", null);
    expect(await s.commands.take("proc", null)).toBeUndefined();
    s.commands.discard("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].resolve({ batchId: "batch-1" });
    expect(await taking).toBe("batch-1");
    expect(s.drive.take).toHaveBeenCalledTimes(1);
    expect(s.batches.getSnapshot().batches.map((batch) => batch.id)).toEqual(["batch-1"]);
    expect(s.state()).toBeUndefined();
    expect(s.linked()?.lastTake.id).toBe("batch-1");
  });

  it("does not reopen the preview when a pengambilan fails after the page is left", async () => {
    const s = setup();
    await previewOf(s, [oe("oe-1")]);
    const taking = s.commands.take("proc", null);
    s.commands.discard("proc");
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].reject(new Error("Gagal menyimpan"));
    await taking;
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("takes nothing from a folder without OE, Form A5, or Rincian Penawaran", async () => {
    const s = setup();
    await previewOf(s, [
      folderFile("notulen", { role: "OTHER", format: "OTHER", problem: "UNSUPPORTED_FORMAT" }),
    ]);
    expect(await s.commands.take("proc", null)).toBeUndefined();
    expect(s.drive.take).not.toHaveBeenCalled();
    expect(s.state()).toMatchObject({ phase: "ready" });
  });

  it("starts each Form A5 from the figures the check read, without a second reading", async () => {
    const s = setup();
    await previewOf(s, [
      formA5("a5-arus", "PT Arus Contoh"),
      formA5("a5-bayu", "CV Bayu Contoh", { formA5: null }),
    ]);
    const taking = s.commands.take("proc", null);
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].resolve({ batchId: "batch-1" });
    await taking;
    const [arus, bayu] = s.batches.getSnapshot().batches[0].items;
    expect(arus).toMatchObject({
      kind: "FORM_A5",
      phase: "ready",
      unread: false,
      vendorName: "PT Arus Contoh",
      values: candidate.values,
      source: { id: "source-1", name: "a5-arus.pdf", sha256: "sha-a5-arus.pdf" },
      candidate: { ...candidate, sha256: "sha-a5-arus.pdf" },
      acknowledged: false,
    });
    expect(bayu).toMatchObject({
      kind: "FORM_A5",
      phase: "ready",
      unread: true,
      vendorName: "CV Bayu Contoh",
      values: { hpb: "", hpj: "", knb: "", tkdn_barang: "", tkdn_jasa: "" },
      candidate: {
        vendorName: "",
        values: { hpb: "", hpj: "", knb: "", tkdn_barang: "", tkdn_jasa: "" },
        sha256: "sha-a5-bayu.pdf",
      },
    });
  });

  it("takes every Form A5 of a large folder into one batch", async () => {
    const s = setup();
    const vendors = Array.from({ length: 12 }, (_, index) => `PT Vendor ${index + 1}`);
    await previewOf(
      s,
      vendors.map((name, index) => formA5(`a5-${index + 1}`, name)),
    );
    const taking = s.commands.take("proc", null);
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].resolve({ batchId: "batch-1" });
    await taking;
    expect(s.batches.getSnapshot().batches[0].items.map((item) => item.vendor)).toEqual(vendors);
  });
});

/** Takes the open preview as this review batch. */
async function takeAs(
  s: ReturnType<typeof setup>,
  batchId: string,
  oeFileId: string | null = null,
) {
  const taking = s.commands.take("proc", oeFileId);
  await vi.waitFor(() => expect(s.takes.length).toBeGreaterThan(0));
  s.takes.at(-1)!.resolve({ batchId });
  s.takes.length = 0;
  return taking;
}

/** Confirms every document of the review batches, as the Evaluator does on the review page. */
function reviewAll(s: ReturnType<typeof setup>) {
  s.batches.replace({
    batches: s.batches.getSnapshot().batches.map((batch) => ({
      ...batch,
      items: batch.items.map((item) => ({ ...item, phase: "confirmed" as const })),
    })),
  });
}

/** Links the Pengadaan to the folder by taking these files as this review batch, then reviews it. */
async function linkedTo(s: ReturnType<typeof setup>, files: FolderFile[], batchId = "batch-1") {
  await previewOf(s, files);
  await takeAs(s, batchId);
  reviewAll(s);
}

describe("the linked Folder Pengadaan", () => {
  it("keeps the folder and its last pengambilan for the Pengadaan after taking", async () => {
    const s = setup();
    s.commands.edit("proc", `  ${LINK}  `);
    const checking = s.commands.check("proc");
    await s.answer(
      0,
      ready({
        files: [
          oe("oe-1"),
          formA5("a5-arus", "PT Arus Contoh"),
          formA5("a5-lama", "PT Lama", { alreadyPresent: true }),
        ],
      }),
      checking,
    );
    expect(s.linked()).toBeUndefined();
    expect(await takeAs(s, "batch-1")).toBe("batch-1");
    expect(s.linked()).toEqual({
      procurementId: "proc",
      link: LINK,
      folder: { id: "contoh", name: "Pengadaan Contoh", url: LINK },
      lastTake: { id: "batch-1", at: "2026-11-19T03:12:00.000Z" },
      taken: ["oe-1", "a5-arus"],
    });
    // The card shows the linked folder again.
    expect(s.state()).toBeUndefined();
    expect(s.linked("proc-lain")).toBeUndefined();
  });

  it("checks the linked folder again since its last pengambilan, without the in-use warning", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    const checking = s.commands.recheck("proc");
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      sinceTakeId: "batch-1",
      phase: "checking",
    });
    expect(s.calls[1].request).toEqual({
      procurementId: "proc",
      link: LINK,
      sinceTakeId: "batch-1",
    });
    const changes = ready({
      checkId: "check-2",
      usedBy: [{ procurementId: "proc-lain", name: "Perbaikan Dermaga" }],
      files: [formA5("a5-baru", "PT Baru", { change: "NEW" })],
    });
    await s.answer(1, changes, checking);
    expect(s.state()).toMatchObject({
      procurementId: "proc",
      link: LINK,
      sinceTakeId: "batch-1",
      phase: "ready",
      check: changes,
    });
  });

  it("checks again only for a linked folder, once at a time", async () => {
    const s = setup();
    await s.commands.recheck("proc");
    expect(s.drive.list).not.toHaveBeenCalled();
    await linkedTo(s, [oe("oe-1")]);
    void s.commands.recheck("proc");
    void s.commands.recheck("proc");
    expect(s.drive.list).toHaveBeenCalledTimes(2);
  });

  it("returns to the linked folder when Periksa lagi is cancelled or its preview closes", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    const linked = s.linked();
    const cancelled = s.commands.recheck("proc");
    s.commands.cancel("proc");
    expect(s.drive.cancel).toHaveBeenCalledWith(s.calls[1].requestId);
    expect(s.state()).toBeUndefined();
    s.calls[1].resolve(listingOf(ready({ checkId: "check-2", files: [] })));
    await cancelled;
    expect(s.state()).toBeUndefined();
    // Nothing new to choose: Batal on the choice.
    const listed = s.commands.recheck("proc");
    s.calls[2].resolve(listingOf(ready({ checkId: "check-3", files: [] })));
    await listed;
    s.commands.cancel("proc");
    expect(s.state()).toBeUndefined();
    const closed = s.commands.recheck("proc");
    await s.answer(3, ready({ checkId: "check-4" }), closed);
    s.commands.discard("proc");
    expect(s.state()).toBeUndefined();
    expect(s.linked()).toEqual(linked);
  });

  it("keeps the linked folder when Periksa lagi fails, and Coba lagi checks since it again", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    const failing = s.commands.recheck("proc");
    await s.answer(1, { status: "FAILED", errorCode: "FOLDER_NOT_ACCESSIBLE" }, failing);
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      sinceTakeId: "batch-1",
      phase: "failed",
      error: "FOLDER_NOT_ACCESSIBLE",
    });
    expect(s.linked()?.lastTake.id).toBe("batch-1");
    void s.commands.check("proc");
    expect(s.calls[2].request).toEqual({
      procurementId: "proc",
      link: LINK,
      sinceTakeId: "batch-1",
    });
    s.calls[2].reject(new Error("Failed to fetch"));
    await vi.waitFor(() => expect(s.state()).toMatchObject({ phase: "failed" }));
    expect(s.state()).toMatchObject({ sinceTakeId: "batch-1", error: "CHECK_INTERRUPTED" });
  });

  it("takes only the new files of Periksa lagi, leaving a changed document the Pengadaan has", async () => {
    const s = setup();
    await linkedTo(s, [
      oe("oe-1"),
      formA5("a5-arus", "PT Arus Contoh"),
      offer("rp-arus", "PT Arus Contoh"),
    ]);
    s.clock.now = new Date("2026-11-20T01:30:00.000Z");
    const checking = s.commands.recheck("proc");
    await s.answer(
      1,
      ready({
        checkId: "check-2",
        files: [
          {
            ...offer("rp-arus", "PT Arus Contoh"),
            version: "2",
            change: "CHANGED",
            alreadyPresent: true,
          },
          formA5("a5-bayu", "CV Bayu Contoh", { change: "NEW" }),
          { ...offer("rp-bayu", "CV Bayu Contoh"), change: "NEW" },
        ],
      }),
      checking,
    );
    expect(await takeAs(s, "batch-2")).toBe("batch-2");
    expect(s.drive.take).toHaveBeenLastCalledWith({ checkId: "check-2", oeFileId: null });
    const batch = s.batches.getSnapshot().batches.find((entry) => entry.id === "batch-2");
    expect(batch?.items.map((item) => [item.kind, item.id])).toEqual([
      ["FORM_A5", "a5-bayu"],
      ["OFFER", "rp-bayu"],
    ]);
    expect(s.linked()).toEqual({
      procurementId: "proc",
      link: LINK,
      folder: { id: "contoh", name: "Pengadaan Contoh", url: LINK },
      lastTake: { id: "batch-2", at: "2026-11-20T01:30:00.000Z" },
      taken: ["oe-1", "a5-arus", "rp-arus", "a5-bayu", "rp-bayu"],
    });
    expect(s.state()).toBeUndefined();
  });

  it("Ganti link empties the link field and keeps what was taken until another folder is taken", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    s.commands.changeLink("proc");
    expect(s.linked()).toBeUndefined();
    expect(s.state()).toEqual({ procurementId: "proc", link: "", phase: "idle" });
    expect(s.batches.getSnapshot().batches.map((batch) => batch.id)).toEqual(["batch-1"]);
    const other = "https://drive.google.com/drive/folders/lain";
    s.commands.edit("proc", other);
    const checking = s.commands.check("proc");
    expect(s.calls[1].request).toEqual({ procurementId: "proc", link: other, sinceTakeId: null });
    const folder = { id: "lain", name: "Folder Lain", url: other };
    await s.answer(
      1,
      ready({ checkId: "check-2", folder, files: [formA5("a5-baru", "PT Baru")] }),
      checking,
    );
    await takeAs(s, "batch-2");
    expect(s.linked()).toEqual({
      procurementId: "proc",
      link: other,
      folder,
      lastTake: { id: "batch-2", at: "2026-11-19T03:12:00.000Z" },
      taken: ["a5-baru"],
    });
    expect(s.batches.getSnapshot().batches.map((batch) => batch.id)).toEqual([
      "batch-1",
      "batch-2",
    ]);
  });

  it("does not change the link while Periksa lagi runs", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    void s.commands.recheck("proc");
    s.commands.changeLink("proc");
    expect(s.state()).toMatchObject({ phase: "checking", sinceTakeId: "batch-1" });
    expect(s.linked()?.lastTake.id).toBe("batch-1");
  });

  it("stays a Periksa lagi while its files are taken and when that fails", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    const checking = s.commands.recheck("proc");
    await s.answer(
      1,
      ready({ checkId: "check-2", files: [formA5("a5-baru", "PT Baru", { change: "NEW" })] }),
      checking,
    );
    const taking = s.commands.take("proc", null);
    expect(s.state()).toMatchObject({ phase: "ready", taking: true, sinceTakeId: "batch-1" });
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].reject(new Error("Gagal menyimpan"));
    await taking;
    expect(s.state()).toMatchObject({ phase: "ready", takeFailed: true, sinceTakeId: "batch-1" });
    expect(s.linked()?.lastTake.id).toBe("batch-1");
  });

  it("does not change the link while files are taken", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    const checking = s.commands.recheck("proc");
    await s.answer(
      1,
      ready({ checkId: "check-2", files: [formA5("a5-baru", "PT Baru", { change: "NEW" })] }),
      checking,
    );
    const taking = s.commands.take("proc", null);
    s.commands.changeLink("proc");
    expect(s.state()).toMatchObject({ phase: "ready", taking: true });
    await vi.waitFor(() => expect(s.takes).toHaveLength(1));
    s.takes[0].resolve({ batchId: "batch-2" });
    await taking;
    expect(s.linked()?.taken).toEqual(["oe-1", "a5-baru"]);
  });

  it("adds to the files taken when the linked folder is checked in full and taken again", async () => {
    const s = setup();
    await linkedTo(s, [oe("oe-1")]);
    // A full check of the same folder, as after a pengambilan that was left unfinished.
    s.store.replace({
      ...s.store.getSnapshot(),
      checks: [{ procurementId: "proc", link: LINK, phase: "idle" }],
    });
    const checking = s.commands.check("proc");
    expect(s.calls[1].request.sinceTakeId).toBeNull();
    await s.answer(
      1,
      ready({ checkId: "check-2", files: [oe("oe-1"), formA5("a5-arus", "PT Arus Contoh")] }),
      checking,
    );
    await takeAs(s, "batch-2");
    expect(s.linked()).toMatchObject({
      lastTake: { id: "batch-2" },
      taken: ["oe-1", "a5-arus"],
    });
  });

  it("checks again only once the review batch of the Pengadaan is finished", async () => {
    const s = setup();
    await previewOf(s, [oe("oe-1"), formA5("a5-arus", "PT Arus Contoh")]);
    await takeAs(s, "batch-1");
    void s.commands.recheck("proc");
    expect(s.drive.list).toHaveBeenCalledTimes(1);
    expect(s.state()).toBeUndefined();
    // Another Pengadaan has its own batch.
    s.commands.edit("proc-lain", LINK);
    void s.commands.check("proc-lain");
    expect(s.drive.list).toHaveBeenCalledTimes(2);
    reviewAll(s);
    void s.commands.recheck("proc");
    expect(s.drive.list).toHaveBeenCalledTimes(3);
    expect(s.calls[2].request).toMatchObject({ procurementId: "proc", sinceTakeId: "batch-1" });
  });

  it("checks no folder at all while a Drive review batch of the Pengadaan is unfinished", async () => {
    const s = setup();
    await previewOf(s, [oe("oe-1"), formA5("a5-arus", "PT Arus Contoh")]);
    await takeAs(s, "batch-1");
    // After Ganti link, another folder waits for the review too.
    s.commands.changeLink("proc");
    s.commands.edit("proc", "https://drive.google.com/drive/folders/lain");
    await s.commands.check("proc");
    expect(s.drive.list).toHaveBeenCalledTimes(1);
    expect(s.state()).toMatchObject({ phase: "idle" });
    // A first check waits too, even without a linked folder.
    s.batches.replace({
      batches: [
        ...s.batches.getSnapshot().batches,
        { ...s.batches.getSnapshot().batches[0], id: "batch-baru", procurementId: "proc-baru" },
      ],
    });
    s.commands.edit("proc-baru", LINK);
    await s.commands.check("proc-baru");
    expect(s.drive.list).toHaveBeenCalledTimes(1);
    reviewAll(s);
    void s.commands.check("proc");
    expect(s.drive.list).toHaveBeenCalledTimes(2);
    expect(s.calls[1].request).toMatchObject({ procurementId: "proc", sinceTakeId: null });
  });
});
