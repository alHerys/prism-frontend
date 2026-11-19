import { describe, expect, it, vi } from "vitest";
import { createDriveBatchUseCases } from "./drive-batch-use-cases";
import { createDriveBatchStore } from "../../../infrastructure/local/documents/drive-batch-store";
import {
  createDriveBatch,
  driveBatchProgress,
  driveBatchTabs,
  driveItemStatus,
} from "../domain/drive-batch";
import type { DriveA5Item } from "../domain/drive-batch";
import type { FolderFile } from "../domain/folder";
import { folderPreview } from "../domain/folder-preview";
import type { A5Candidate, ExistingA5Vendor, IntakeItem, IntakeSource } from "../domain/intake";
import type { ReviewWorkflow } from "./ports";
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

function setup({
  files = [
    oe,
    formA5("a5-arus", "PT Arus Contoh"),
    offer("rp-arus", "PT Arus Contoh"),
    formA5("a5-bayu", "CV Bayu Contoh", false),
    offer("rp-bayu", "CV Bayu Contoh"),
  ],
  reviewWorkflow = "SAVE_CONFIRMS" as ReviewWorkflow,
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
        preview: folderPreview(files),
        sources,
      }),
    ],
  });
  let existing: ExistingA5Vendor[] = [];
  const published: IntakeItem[] = [];
  const publish = vi.fn(async (_procurementId: string, item: IntakeItem) => {
    published.push(item);
    return { documentId: `doc-${item.id}` };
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
  const commands = createDriveBatchUseCases({
    store,
    assets: {
      file: (id) => ({ name: id, size: 100, arrayBuffer: async () => new ArrayBuffer(100) }),
    },
    extraction,
    publication: { existing: () => existing, publish },
    reviewWorkflow,
  });
  const batch = () => store.getSnapshot().batches[0];
  const item = (id: string) => batch().items.find((entry) => entry.id === id)!;
  const a5 = (id: string) => item(id) as DriveA5Item;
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
    status,
    setExisting: (vendors: ExistingA5Vendor[]) => {
      existing = vendors;
    },
  };
}

describe("reviewing the Form A5 of a Folder Pengadaan", () => {
  it("saves a Form A5 for a new Vendor through the Form A5 publication", async () => {
    const s = setup();
    expect(s.status("a5-arus")).toBe("periksa");
    expect(s.status("rp-arus")).toBe("menunggu-a5");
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
    expect(s.status("rp-bayu")).toBe("menunggu-a5");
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
    expect(s.status("rp-arus")).toBe("menunggu-a5");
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
    s.commands.skip("batch", "a5-bayu");
    await s.commands.save("batch", "a5-arus");
    expect(driveDrafts(s.store.getSnapshot())).toEqual([
      { procurementId: "proc", batchId: "batch", itemId: "oe", name: "oe.xlsx", kind: "OE" },
      {
        procurementId: "proc",
        batchId: "batch",
        itemId: "rp-arus",
        name: "rp-arus.xlsx",
        kind: "OFFER",
        vendorName: "PT Arus Contoh",
      },
    ]);
    expect(unfinishedDriveBatch(s.store.getSnapshot(), "lain")).toBeUndefined();
    const done = setup({ files: [formA5("a5-arus", "PT Arus Contoh")] });
    await done.commands.save("batch", "a5-arus");
    expect(driveDrafts(done.store.getSnapshot())).toEqual([]);
    expect(unfinishedDriveBatch(done.store.getSnapshot(), "proc")).toBeUndefined();
  });
});
