import { describe, expect, it, vi } from "vitest";
import { createDriveBatchUseCases } from "./drive-batch-use-cases";
import { createDriveBatchStore } from "../../../infrastructure/local/documents/drive-batch-store";
import {
  createDriveBatch,
  driveBatchProgress,
  driveBatchTabs,
  driveItemStatus,
} from "../domain/drive-batch";
import type { DriveA5Item, DriveSheetItem } from "../domain/drive-batch";
import type { FolderFile } from "../domain/folder";
import type { DocumentRecord } from "../domain/models";
import type { SpreadsheetSheet } from "../domain/spreadsheet";
import { folderPreview } from "../domain/folder-preview";
import type { A5Candidate, ExistingA5Vendor, IntakeItem, IntakeSource } from "../domain/intake";
import type { ReviewWorkflow } from "./ports";
import type { PreparedSpreadsheet } from "./spreadsheet-ports";
import { driveDrafts, unfinishedDriveBatch } from "./queries";

const values = { hpb: "1000", hpj: "300", knb: "25", tkdn_barang: "0.4", tkdn_jasa: "0.3" };
const empty = { hpb: "", hpj: "", knb: "", tkdn_barang: "", tkdn_jasa: "" };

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
const formA5 = (id: string, vendorName: string, read = true) =>
  folderFile(id, {
    vendorName,
    formA5: read ? { vendorName, values, sources: [], warnings: [] } : null,
  });
const offer = (id: string, vendorName: string) =>
  folderFile(id, { name: `${id}.xlsx`, format: "XLSX", role: "VENDOR_BID", vendorName });
const oe = folderFile("oe", { name: "oe.xlsx", format: "XLSX", role: "OE" });

const table = (id: string): SpreadsheetSheet => ({ id, name: id, rows: [], warnings: [] });
/** The tables the spreadsheet reader found in a workbook, the first one proposed. */
const workbook = (name: string): PreparedSpreadsheet => ({
  id: `pending-${name}`,
  name,
  sheets: ["RAB", "RAB Lanjutan"].map((id) => ({ id, name: id, rows: 0, table: table(id) })),
});

/** A spreadsheet port that keeps what was published and confirmed. */
function spreadsheetPort(kind: "OE" | "OFFER") {
  const documents: DocumentRecord[] = [];
  return {
    documents,
    prepare: vi.fn(async (file: { name: string }) => workbook(file.name)),
    publish: vi.fn(
      async (input: {
        pendingId: string;
        sheetId: string;
        procurementId: string;
        vendorId?: string;
      }) => {
        const document = {
          id: `doc-${input.pendingId}`,
          procurementId: input.procurementId,
          vendorId: input.vendorId,
          kind,
          name: input.pendingId,
          revision: 1,
          status: "REVIEW_REQUIRED",
          sheetId: input.sheetId,
        } as unknown as DocumentRecord;
        documents.push(document);
        return document;
      },
    ),
    release: vi.fn(),
    saveAndConfirm: vi.fn(
      async (input: { documentId: string; expectedRevision: number; acknowledged: boolean }) => {
        const document = documents.find((entry) => entry.id === input.documentId)!;
        if (document.revision !== input.expectedRevision) throw new Error("Revisi berubah.");
        Object.assign(document, { status: "CONFIRMED", revision: document.revision + 1 });
        return document;
      },
    ),
  };
}

function setup({
  files = [
    oe,
    formA5("a5-arus", "PT Arus Contoh"),
    offer("rp-arus", "PT Arus Contoh"),
    formA5("a5-bayu", "CV Bayu Contoh", false),
    offer("rp-bayu", "CV Bayu Contoh"),
  ],
  reviewWorkflow = "SAVE_CONFIRMS" as ReviewWorkflow,
  drafting = false,
  preview = folderPreview(files),
} = {}) {
  const sources: Record<string, IntakeSource> = Object.fromEntries(
    files
      .filter((file) => file.role === "FORM_A5")
      .map((file) => [
        file.id,
        { id: `source-${file.id}`, name: file.name, path: `blob:${file.id}`, sha256: file.id },
      ]),
  );
  const store = createDriveBatchStore();
  store.replace({
    batches: [
      createDriveBatch({
        id: "batch",
        procurementId: "proc",
        folder: { id: "folder", name: "Pengadaan Contoh", url: "https://drive.google.com/x" },
        preview,
        sources,
      }),
    ],
  });
  let existing: ExistingA5Vendor[] = [];
  const published: IntakeItem[] = [];
  const publish = vi.fn(async (_procurementId: string, item: IntakeItem) => {
    published.push(item);
    const documentId = `doc-${item.id}`;
    const document = { id: documentId, name: item.source.name, revision: 1 };
    // Like the Form A5 publication: the Vendor is matched by name, or created.
    const vendor = existing.find(
      (entry) => entry.name.toLowerCase() === item.vendorName.trim().toLowerCase(),
    );
    existing = vendor
      ? existing.map((entry) => (entry === vendor ? { ...entry, document } : entry))
      : [...existing, { id: `vendor-${item.id}`, name: item.vendorName.trim(), document }];
    return { documentId };
  });
  const reads: {
    sourceName: string;
    resolve: (candidate: A5Candidate) => void;
    reject: (error: Error) => void;
  }[] = [];
  const extraction = {
    extract: vi.fn(
      (file: { name: string }) =>
        new Promise<A5Candidate>((resolve, reject) => {
          reads.push({ sourceName: file.name, resolve, reject });
        }),
    ),
    cancel: vi.fn(),
  };
  const ownerEstimate = spreadsheetPort("OE");
  const offerSpreadsheet = spreadsheetPort("OFFER");
  const drive = {
    source: vi.fn(async (file: FolderFile) => ({
      name: file.name,
      size: 100,
      arrayBuffer: async () => new ArrayBuffer(100),
    })),
    skip: vi.fn(async () => undefined),
  };
  const addVendor = vi.fn(async (procurementId: string, name: string) => {
    const vendor = { id: `vendor-${existing.length + 1}`, procurementId, name };
    existing = [...existing, { id: vendor.id, name }];
    return vendor;
  });
  const commands = createDriveBatchUseCases({
    store,
    assets: {
      file: (id) => ({ name: id, size: 100, arrayBuffer: async () => new ArrayBuffer(100) }),
    },
    extraction,
    publication: { existing: () => existing, publish },
    drive,
    ownerEstimate,
    offerSpreadsheet,
    vendors: { addVendor },
    reviewWorkflow,
    oeWorkspaceDraft: (procurementId) => drafting && procurementId === "proc",
  });
  const batch = () => store.getSnapshot().batches[0];
  const item = (id: string) => batch().items.find((entry) => entry.id === id)!;
  const a5 = (id: string) => item(id) as DriveA5Item;
  const sheet = (id: string) => item(id) as DriveSheetItem;
  const status = (id: string) => driveItemStatus(batch(), item(id));
  return {
    store,
    batch,
    commands,
    publish,
    published,
    extraction,
    reads,
    a5,
    sheet,
    status,
    drive,
    ownerEstimate,
    offerSpreadsheet,
    addVendor,
    setExisting: (vendors: ExistingA5Vendor[]) => {
      existing = vendors;
    },
  };
}

describe("reviewing the Form A5 of a Folder Pengadaan", () => {
  it("saves a Form A5 for a new Vendor through the Form A5 publication", async () => {
    const s = setup();
    expect(s.status("a5-arus")).toBe("periksa");
    expect(s.status("rp-arus")).toBe("periksa");
    s.commands.edit("batch", "a5-arus", { vendorName: "PT Arus Contoh Baru" });
    await s.commands.save("batch", "a5-arus");
    expect(s.publish).toHaveBeenCalledTimes(1);
    expect(s.published[0]).toMatchObject({
      id: "a5-arus",
      vendorName: "PT Arus Contoh Baru",
      values,
      acknowledged: true,
      source: { id: "source-a5-arus", sha256: "a5-arus" },
      candidate: { vendorName: "PT Arus Contoh", values, sha256: "a5-arus" },
    });
    expect(s.a5("a5-arus")).toMatchObject({ phase: "confirmed", documentId: "doc-a5-arus" });
    expect(s.status("a5-arus")).toBe("terkonfirmasi");
    expect(s.status("rp-arus")).toBe("periksa");
  });

  it("asks which Form A5 to use for a Vendor the Pengadaan already has", async () => {
    const s = setup();
    const vendor = {
      id: "vendor-arus",
      name: "pt arus contoh",
      document: { id: "doc-lama", name: "A5 lama.pdf", revision: 2 },
    };
    s.setExisting([vendor]);
    expect(s.commands.conflicts("batch")).toEqual([
      expect.objectContaining({ key: "pt arus contoh", existing: vendor }),
    ]);
    await expect(s.commands.save("batch", "a5-arus")).rejects.toThrow("Pilih Form A5");
    expect(s.publish).not.toHaveBeenCalled();
    s.commands.resolve("batch", "pt arus contoh", "a5-arus");
    expect(s.commands.conflicts("batch")).toEqual([]);
    await s.commands.save("batch", "a5-arus");
    expect(s.published[0]).toMatchObject({ id: "a5-arus", target: vendor });
    expect(s.status("a5-arus")).toBe("terkonfirmasi");
  });

  it("keeps the Form A5 the Pengadaan has when the Evaluator chooses it", () => {
    const s = setup();
    s.setExisting([
      {
        id: "vendor-arus",
        name: "PT Arus Contoh",
        document: { id: "doc-lama", name: "A5 lama.pdf", revision: 1 },
      },
    ]);
    s.commands.resolve("batch", "pt arus contoh", "vendor-arus");
    expect(s.status("a5-arus")).toBe("dilewati");
    expect(s.status("rp-arus")).toBe("dilewati");
    expect(() => s.commands.resolve("batch", "pt arus contoh", "lain")).toThrow();
  });

  it("asks again when a corrected name meets another Form A5 of the batch", async () => {
    const s = setup();
    s.commands.edit("batch", "a5-bayu", { vendorName: "PT ARUS CONTOH", values });
    expect(s.commands.conflicts("batch")[0].items.map((item) => item.id)).toEqual([
      "a5-arus",
      "a5-bayu",
    ]);
    await expect(s.commands.save("batch", "a5-bayu")).rejects.toThrow("Pilih Form A5");
  });

  it("skips a Form A5 and its Rincian Penawaran with it", async () => {
    const s = setup();
    s.commands.skip("batch", "a5-arus");
    expect(s.status("a5-arus")).toBe("dilewati");
    expect(s.status("rp-arus")).toBe("dilewati");
    expect(s.status("rp-bayu")).toBe("periksa");
    s.commands.edit("batch", "a5-arus", { vendorName: "Lain" });
    expect(s.a5("a5-arus").vendorName).toBe("PT Arus Contoh");
    await expect(s.commands.save("batch", "a5-arus")).rejects.toThrow("belum siap");
    expect(s.publish).not.toHaveBeenCalled();
  });

  it("saves a Form A5 the backend could not read once its figures are typed", async () => {
    const s = setup();
    expect(s.status("a5-bayu")).toBe("gagal");
    await expect(s.commands.save("batch", "a5-bayu")).rejects.toThrow();
    s.commands.edit("batch", "a5-bayu", { values });
    await s.commands.save("batch", "a5-bayu");
    expect(s.published[0]).toMatchObject({
      id: "a5-bayu",
      vendorName: "CV Bayu Contoh",
      values,
      candidate: { vendorName: "", values: empty },
    });
    expect(s.status("a5-bayu")).toBe("terkonfirmasi");
    expect(s.status("rp-bayu")).toBe("periksa");
  });

  it("reads an unread Form A5 again on Coba lagi, keeping the figures already typed", async () => {
    const s = setup();
    s.commands.edit("batch", "a5-bayu", { values: { ...empty, knb: "77" } });
    const retry = s.commands.retry("batch", "a5-bayu");
    expect(s.a5("a5-bayu").reading).toBe(true);
    expect(s.reads[0].sourceName).toBe("source-a5-bayu");
    s.reads[0].resolve({
      sha256: "a5-bayu",
      vendorName: "CV Bayu",
      values: { ...values, knb: "25" },
      sources: [],
      warnings: [],
    });
    await retry;
    expect(s.a5("a5-bayu")).toMatchObject({
      unread: false,
      reading: false,
      vendorName: "CV Bayu Contoh",
      values: { ...values, knb: "77" },
      candidate: { vendorName: "CV Bayu", values: { ...values, knb: "25" } },
    });
    expect(s.status("a5-bayu")).toBe("periksa");
  });

  it("keeps an unread Form A5 open for typing when Coba lagi fails", async () => {
    const s = setup();
    const retry = s.commands.retry("batch", "a5-bayu");
    s.reads[0].reject(new Error("Layanan pembaca belum tersedia."));
    await retry;
    expect(s.a5("a5-bayu")).toMatchObject({
      unread: true,
      reading: false,
      error: "Layanan pembaca belum tersedia.",
    });
    const mismatch = s.commands.retry("batch", "a5-bayu");
    s.reads[1].resolve({ sha256: "lain", vendorName: "", values, sources: [], warnings: [] });
    await mismatch;
    expect(s.a5("a5-bayu")).toMatchObject({
      unread: true,
      error: expect.stringContaining("cocok"),
    });
    await s.commands.retry("batch", "a5-arus");
    expect(s.extraction.extract).toHaveBeenCalledTimes(2);
    s.commands.edit("batch", "a5-bayu", { values: { ...empty, hpb: "10" } });
    expect(s.a5("a5-bayu").error).toBeUndefined();
  });

  it("ignores a late reading of a Form A5 skipped meanwhile", async () => {
    const s = setup();
    const retry = s.commands.retry("batch", "a5-bayu");
    s.commands.skip("batch", "a5-bayu");
    expect(s.extraction.cancel).toHaveBeenCalledWith("batch:a5-bayu");
    s.reads[0].resolve({ sha256: "a5-bayu", vendorName: "", values, sources: [], warnings: [] });
    await retry;
    expect(s.a5("a5-bayu")).toMatchObject({ phase: "skipped", unread: true, values: empty });
  });

  it("asks for the warnings to be acknowledged where Simpan does not confirm them", async () => {
    const warned = folderFile("a5-cakra", {
      vendorName: "PT Cakra",
      formA5: { vendorName: "PT Cakra", values, sources: [], warnings: ["Periksa KNB."] },
    });
    const s = setup({ files: [warned], reviewWorkflow: "SEPARATE_CONFIRMATION" });
    await expect(s.commands.save("batch", "a5-cakra")).rejects.toThrow("peringatan");
    s.commands.edit("batch", "a5-cakra", { acknowledged: true });
    s.commands.edit("batch", "a5-cakra", { values: { ...values, knb: "26" } });
    expect(s.a5("a5-cakra").acknowledged).toBe(false);
    s.commands.edit("batch", "a5-cakra", { acknowledged: true });
    await s.commands.save("batch", "a5-cakra");
    expect(s.published[0]).toMatchObject({ acknowledged: true, values: { knb: "26" } });

    const saving = setup({ files: [warned] });
    await saving.commands.save("batch", "a5-cakra");
    expect(saving.published[0]).toMatchObject({ acknowledged: true });
  });

  it("keeps the review when the publication refuses it", async () => {
    const s = setup();
    s.publish.mockRejectedValueOnce(new Error("Vendor tujuan telah berubah."));
    await expect(s.commands.save("batch", "a5-arus")).rejects.toThrow("telah berubah");
    expect(s.a5("a5-arus")).toMatchObject({
      phase: "ready",
      publishing: false,
      error: "Vendor tujuan telah berubah.",
    });
    expect(s.status("rp-arus")).toBe("periksa");
  });
});

describe("reviewing the OE and Rincian Penawaran of a Folder Pengadaan", () => {
  it("confirms the OE on the table chosen with Konfirmasi", async () => {
    const s = setup();
    await s.commands.open("batch", "oe");
    expect(s.drive.source).toHaveBeenCalledWith(oe);
    expect(s.ownerEstimate.prepare).toHaveBeenCalledWith(
      expect.objectContaining({ name: "oe.xlsx" }),
      expect.any(Function),
    );
    expect(s.sheet("oe")).toMatchObject({
      sheetId: "RAB",
      workbook: { id: "pending-oe.xlsx", sheets: [table("RAB"), table("RAB Lanjutan")] },
    });
    s.commands.chooseSheet("batch", "oe", "RAB Lanjutan");
    expect(s.status("oe")).toBe("periksa");
    await s.commands.confirm("batch", "oe");
    expect(s.ownerEstimate.publish).toHaveBeenCalledWith({
      pendingId: "pending-oe.xlsx",
      sheetId: "RAB Lanjutan",
      procurementId: "proc",
    });
    expect(s.ownerEstimate.saveAndConfirm).toHaveBeenCalledWith({
      documentId: "doc-pending-oe.xlsx",
      expectedRevision: 1,
      edits: [],
      acknowledged: true,
    });
    expect(s.status("oe")).toBe("terkonfirmasi");
    expect(driveBatchProgress(s.batch())).toEqual({ done: 1, total: 5 });
  });

  it("refuses the OE of a Pengadaan that has an OE Workspace Draft", async () => {
    const s = setup({ drafting: true });
    await s.commands.open("batch", "oe");
    await expect(s.commands.confirm("batch", "oe")).rejects.toThrow(
      "OE sedang disusun di OE Workspace.",
    );
    expect(s.sheet("oe")).toMatchObject({ error: "OE sedang disusun di OE Workspace." });
    // Simpan semua leaves it too, and saves the rest.
    await s.commands.confirmRest("batch");
    expect(s.ownerEstimate.publish).not.toHaveBeenCalled();
    expect(s.status("oe")).not.toBe("terkonfirmasi");
    expect(s.status("a5-arus")).toBe("terkonfirmasi");
  });

  it("confirms nothing that was not read, and reads a failed table again", async () => {
    const s = setup();
    s.ownerEstimate.prepare.mockRejectedValueOnce(new Error("Tabel detail OE belum dikenali."));
    await s.commands.open("batch", "oe");
    expect(s.sheet("oe").error).toBe("Tabel detail OE belum dikenali.");
    expect(s.status("oe")).toBe("gagal");
    await s.commands.confirm("batch", "oe");
    expect(s.status("oe")).toBe("gagal");
    // Konfirmasi before its tables were shown confirms nothing.
    const reading = s.commands.open("batch", "oe");
    expect(s.sheet("oe")).toMatchObject({ reading: true, error: undefined });
    expect(s.status("oe")).toBe("periksa");
    await expect(s.commands.confirm("batch", "oe")).rejects.toThrow("Tabel belum terbaca.");
    await reading;
    expect(s.ownerEstimate.publish).not.toHaveBeenCalled();
    expect(s.status("oe")).toBe("periksa");
  });

  it("starts a table the folder check could not read as failed, and reads it on Coba lagi", async () => {
    const unread = { ...oe, notRead: true as const };
    // Taken before files that could not be read were left out of a pengambilan.
    const s = setup({
      files: [unread],
      preview: { ...folderPreview([]), oeOptions: [unread], oe: unread, taken: [unread] },
    });
    expect(s.sheet("oe").error).toBe("Berkas belum bisa dibaca.");
    expect(s.status("oe")).toBe("gagal");
    // Simpan semua leaves it for its own look.
    expect(await s.commands.confirmRest("batch")).toBe(1);
    expect(s.ownerEstimate.prepare).not.toHaveBeenCalled();
    await s.commands.open("batch", "oe");
    expect(s.ownerEstimate.prepare).toHaveBeenCalledTimes(1);
    expect(s.sheet("oe")).toMatchObject({ error: undefined, sheetId: "RAB" });
    expect(s.status("oe")).toBe("periksa");
  });

  it("reads every table in the background, one at a time, leaving a failed one for Coba lagi", async () => {
    const unread = { ...oe, notRead: true as const };
    const offers = [offer("rp-arus", "PT Arus"), offer("rp-bayu", "CV Bayu")];
    const taken = folderPreview(offers);
    // Taken before files that could not be read were left out of a pengambilan.
    const s = setup({
      files: [unread, ...offers],
      preview: { ...taken, oeOptions: [unread], oe: unread, taken: [unread, ...taken.taken] },
    });
    const waiting: (() => void)[] = [];
    s.offerSpreadsheet.prepare.mockImplementation(
      (file: { name: string }) =>
        new Promise((resolve) => waiting.push(() => resolve(workbook(file.name)))),
    );
    const reading = s.commands.readAll("batch");
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    expect(s.sheet("rp-arus").reading).toBe(true);
    expect(s.sheet("rp-bayu").reading).toBeFalsy();
    waiting[0]();
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    expect(s.sheet("rp-arus").sheetId).toBe("RAB");
    waiting[1]();
    await reading;
    expect(s.sheet("rp-bayu").sheetId).toBe("RAB");
    // The OE the folder check could not read costs a reading only on Coba lagi.
    expect(s.ownerEstimate.prepare).not.toHaveBeenCalled();
    expect(s.status("oe")).toBe("gagal");
  });

  it("confirms a saved OE on the next Konfirmasi when confirming it failed", async () => {
    const s = setup();
    await s.commands.open("batch", "oe");
    s.ownerEstimate.saveAndConfirm.mockRejectedValueOnce(new Error("Nilai belum tersedia."));
    await expect(s.commands.confirm("batch", "oe")).rejects.toThrow("Nilai belum tersedia.");
    expect(s.sheet("oe")).toMatchObject({
      error: "Nilai belum tersedia.",
      document: { id: "doc-pending-oe.xlsx", revision: 1 },
    });
    expect(s.status("oe")).toBe("periksa");
    // The saved table stays the one saved.
    s.commands.chooseSheet("batch", "oe", "RAB Lanjutan");
    expect(s.sheet("oe").sheetId).toBe("RAB");
    await s.commands.confirm("batch", "oe");
    expect(s.ownerEstimate.publish).toHaveBeenCalledTimes(1);
    expect(s.status("oe")).toBe("terkonfirmasi");
  });

  it("confirms a Rincian Penawaran before its Form A5, which then joins the same Vendor", async () => {
    const s = setup();
    await s.commands.open("batch", "rp-arus");
    s.commands.chooseSheet("batch", "rp-arus", "RAB Lanjutan");
    expect(s.commands.offerVendor("batch", "rp-arus")).toEqual({
      kind: "FORM_A5",
      name: "PT Arus Contoh",
    });
    await s.commands.confirm("batch", "rp-arus");
    expect(s.addVendor).toHaveBeenCalledWith("proc", "PT Arus Contoh");
    expect(s.offerSpreadsheet.publish).toHaveBeenCalledWith({
      pendingId: "pending-rp-arus.xlsx",
      sheetId: "RAB Lanjutan",
      procurementId: "proc",
      vendorId: "vendor-1",
    });
    expect(s.status("rp-arus")).toBe("terkonfirmasi");
    expect(s.status("a5-arus")).toBe("periksa");
    // The Vendor it made has no Form A5 yet: the Form A5 goes to it, without a conflict.
    expect(s.commands.conflicts("batch")).toEqual([]);
    await s.commands.save("batch", "a5-arus");
    expect(s.published[0].target).toMatchObject({ id: "vendor-1", name: "PT Arus Contoh" });
    expect(s.status("a5-arus")).toBe("terkonfirmasi");
    // Saving a Form A5 no longer saves its Rincian Penawaran.
    s.commands.edit("batch", "a5-bayu", { values });
    await s.commands.save("batch", "a5-bayu");
    expect(s.offerSpreadsheet.publish).toHaveBeenCalledTimes(1);
    expect(s.status("rp-bayu")).toBe("periksa");
  });

  it("attaches a Rincian Penawaran without a Form A5 to the Vendor of the same name", async () => {
    const s = setup({ files: [offer("rp-cakra", "PT Cakra Contoh")] });
    s.setExisting([{ id: "vendor-cakra", name: "pt cakra contoh" }]);
    expect(s.commands.offerVendor("batch", "rp-cakra")).toEqual({
      kind: "EXISTING",
      name: "pt cakra contoh",
    });
    await s.commands.open("batch", "rp-cakra");
    await s.commands.confirm("batch", "rp-cakra");
    expect(s.addVendor).not.toHaveBeenCalled();
    expect(s.offerSpreadsheet.publish).toHaveBeenCalledWith(
      expect.objectContaining({ pendingId: "pending-rp-cakra.xlsx", vendorId: "vendor-cakra" }),
    );
    expect(s.status("rp-cakra")).toBe("terkonfirmasi");
  });

  it("creates the Vendor of a Rincian Penawaran without a Form A5 once it is confirmed", async () => {
    const s = setup({ files: [offer("rp-cakra", "PT Cakra")] });
    expect(s.commands.offerVendor("batch", "rp-cakra")).toEqual({ kind: "NEW", name: "PT Cakra" });
    s.commands.nameVendor("batch", "rp-cakra", "PT Cakra Contoh");
    expect(s.commands.offerVendor("batch", "rp-cakra")).toEqual({
      kind: "NEW",
      name: "PT Cakra Contoh",
    });
    expect(driveBatchTabs(s.batch()).map((tab) => tab.label)).toEqual(["PT Cakra Contoh"]);
    await s.commands.open("batch", "rp-cakra");
    expect(s.addVendor).not.toHaveBeenCalled();
    s.offerSpreadsheet.publish.mockRejectedValueOnce(new Error("Penawaran belum tersimpan."));
    await expect(s.commands.confirm("batch", "rp-cakra")).rejects.toThrow("belum tersimpan");
    expect(s.addVendor).toHaveBeenCalledWith("proc", "PT Cakra Contoh");
    expect(s.sheet("rp-cakra").error).toBe("Penawaran belum tersimpan.");
    expect(s.status("rp-cakra")).toBe("periksa");
    // The Vendor is made: its name no longer changes, and leaving again saves to it.
    expect(s.commands.offerVendor("batch", "rp-cakra")).toEqual({
      kind: "EXISTING",
      name: "PT Cakra Contoh",
    });
    s.commands.nameVendor("batch", "rp-cakra", "PT Lain");
    await s.commands.confirm("batch", "rp-cakra");
    expect(s.addVendor).toHaveBeenCalledTimes(1);
    expect(s.offerSpreadsheet.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ vendorId: "vendor-1" }),
    );
    expect(s.status("rp-cakra")).toBe("terkonfirmasi");
  });

  it("skips a Rincian Penawaran with its Form A5 and lets its tables go", async () => {
    const s = setup();
    await s.commands.open("batch", "rp-arus");
    s.commands.skip("batch", "a5-arus");
    expect(s.status("rp-arus")).toBe("dilewati");
    expect(s.offerSpreadsheet.release).toHaveBeenCalledWith("pending-rp-arus.xlsx");
    await s.commands.confirm("batch", "rp-arus");
    expect(s.offerSpreadsheet.publish).not.toHaveBeenCalled();
    // A skipped Rincian Penawaran opened later is shown, never held for saving.
    s.commands.skip("batch", "a5-bayu");
    await s.commands.open("batch", "rp-bayu");
    expect(s.sheet("rp-bayu").workbook?.sheets).toHaveLength(2);
    expect(s.offerSpreadsheet.release).toHaveBeenCalledWith("pending-rp-bayu.xlsx");

    // Keeping the Form A5 the Pengadaan already has skips the Rincian Penawaran of the folder too.
    const kept = setup();
    kept.setExisting([{ id: "vendor-bayu", name: "CV Bayu Contoh" }]);
    await kept.commands.open("batch", "rp-bayu");
    kept.commands.resolve("batch", "cv bayu contoh", "vendor-bayu");
    expect(kept.status("rp-bayu")).toBe("dilewati");
    expect(kept.offerSpreadsheet.release).toHaveBeenCalledWith("pending-rp-bayu.xlsx");
  });
});

describe("Selesai with documents left", () => {
  it("Simpan semua confirms what needs no look of its own and keeps the rest as drafts", async () => {
    const s = setup({
      files: [
        oe,
        formA5("a5-arus", "PT Arus Contoh"),
        offer("rp-arus", "PT Arus Contoh"),
        // Unread: its figures need typing, so it and its Rincian Penawaran stay drafts.
        formA5("a5-bayu", "CV Bayu Contoh", false),
        offer("rp-bayu", "CV Bayu Contoh"),
      ],
    });
    const left = await s.commands.confirmRest("batch");
    expect(left).toBe(2);
    expect(["oe", "a5-arus", "rp-arus", "a5-bayu", "rp-bayu"].map(s.status)).toEqual([
      "terkonfirmasi",
      "terkonfirmasi",
      "terkonfirmasi",
      "gagal",
      "periksa",
    ]);
    // Never opened, the tables were read to be confirmed.
    expect(s.ownerEstimate.prepare).toHaveBeenCalledTimes(1);
    expect(s.offerSpreadsheet.publish).toHaveBeenCalledTimes(1);
  });

  it("Simpan semua leaves a Form A5 with a warning or in conflict for its own look", async () => {
    const warned = folderFile("a5-arus", {
      vendorName: "PT Arus Contoh",
      formA5: { vendorName: "PT Arus Contoh", values, sources: [], warnings: ["Periksa HPB."] },
    });
    const s = setup({ files: [warned, formA5("a5-bayu", "CV Bayu Contoh")] });
    s.setExisting([
      {
        id: "vendor-bayu",
        name: "CV Bayu Contoh",
        document: { id: "d", name: "lama.pdf", revision: 1 },
      },
    ]);
    expect(await s.commands.confirmRest("batch")).toBe(2);
    expect(s.publish).not.toHaveBeenCalled();
  });

  it("Buang semua skips every document not confirmed and keeps the confirmed ones", async () => {
    const s = setup();
    await s.commands.open("batch", "oe");
    await s.commands.confirm("batch", "oe");
    await s.commands.open("batch", "rp-bayu");
    s.commands.discardRest("batch");
    expect(["oe", "a5-arus", "rp-arus", "a5-bayu", "rp-bayu"].map(s.status)).toEqual([
      "terkonfirmasi",
      "dilewati",
      "dilewati",
      "dilewati",
      "dilewati",
    ]);
    expect(s.offerSpreadsheet.release).toHaveBeenCalledWith("pending-rp-bayu.xlsx");
    expect(driveBatchProgress(s.batch())).toEqual({ done: 5, total: 5 });
    expect(s.drive.skip.mock.calls.map((call) => (call as unknown[])[1])).toEqual([
      "a5-arus",
      "rp-arus",
      "a5-bayu",
      "rp-bayu",
    ]);
  });
});

describe("the tabs of a Drive review batch", () => {
  it("shows the OE, then one tab per Vendor in preview order, each with its progress", async () => {
    const s = setup();
    const tabs = () =>
      driveBatchTabs(s.batch()).map((tab) => ({
        label: tab.label,
        items: tab.items.map((item) => item.id),
        ...driveBatchProgress(s.batch(), tab.items),
      }));
    expect(tabs()).toEqual([
      { label: "OE", items: ["oe"], done: 0, total: 1 },
      { label: "PT Arus Contoh", items: ["a5-arus", "rp-arus"], done: 0, total: 2 },
      { label: "CV Bayu Contoh", items: ["a5-bayu", "rp-bayu"], done: 0, total: 2 },
    ]);
    s.commands.edit("batch", "a5-arus", { vendorName: "PT Arus Contoh Tbk" });
    s.commands.skip("batch", "a5-bayu");
    await s.commands.save("batch", "a5-arus");
    expect(tabs()).toEqual([
      { label: "OE", items: ["oe"], done: 0, total: 1 },
      { label: "PT Arus Contoh Tbk", items: ["a5-arus", "rp-arus"], done: 1, total: 2 },
      { label: "CV Bayu Contoh", items: ["a5-bayu", "rp-bayu"], done: 2, total: 2 },
    ]);
    expect(driveBatchProgress(s.batch())).toEqual({ done: 3, total: 5 });
  });

  it("names a Vendor tab after the Rincian Penawaran when the folder has no Form A5 for it", () => {
    const s = setup({ files: [offer("rp-cakra", "PT Cakra")] });
    expect(driveBatchTabs(s.batch()).map((tab) => tab.label)).toEqual(["PT Cakra"]);
    expect(s.status("rp-cakra")).toBe("periksa");
  });
});

describe("unfinished documents of Drive review batches", () => {
  it("count as Draft until saved or skipped", async () => {
    const s = setup();
    expect(unfinishedDriveBatch(s.store.getSnapshot(), "proc")?.id).toBe("batch");
    // A file that could not be read says so.
    expect(
      driveDrafts(s.store.getSnapshot()).map(({ itemId, failed }) => [itemId, failed]),
    ).toContainEqual(["a5-bayu", true]);
    s.commands.skip("batch", "a5-bayu");
    await s.commands.save("batch", "a5-arus");
    expect(driveDrafts(s.store.getSnapshot())).toEqual([
      {
        procurementId: "proc",
        batchId: "batch",
        itemId: "oe",
        name: "oe.xlsx",
        kind: "OE",
        failed: false,
      },
      {
        procurementId: "proc",
        batchId: "batch",
        itemId: "rp-arus",
        name: "rp-arus.xlsx",
        kind: "OFFER",
        vendorName: "PT Arus Contoh",
        failed: false,
      },
    ]);
    expect(unfinishedDriveBatch(s.store.getSnapshot(), "lain")).toBeUndefined();
    const done = setup({ files: [formA5("a5-arus", "PT Arus Contoh")] });
    await done.commands.save("batch", "a5-arus");
    expect(driveDrafts(done.store.getSnapshot())).toEqual([]);
    expect(unfinishedDriveBatch(done.store.getSnapshot(), "proc")).toBeUndefined();
  });
});
