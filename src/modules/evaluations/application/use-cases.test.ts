// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createEvaluationsUseCases } from "./use-cases";
import type { Snapshot } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
const snapshot: Snapshot = {
  id: "old-result",
  procurementId: "proc",
  module: "HEA",
  actor: null,
  createdAt: "",
  status: "PARTIAL",
  rows: [],
  excluded: ["Unconfirmed"],
  inputs: { decimal: "1.0001" },
  policy: "Original",
};
const procurement = {
  id: "proc",
  name: "Procurement",
  number: "P-1",
  functionName: "Asset Operation Kalimantan",
  category: "Jasa" as const,
  createdAt: "",
  preferenceRevision: 0,
  preferenceConfirmed: false,
};
it("awaits the original snapshot download before recording export", async () => {
  const calls: string[] = [];
  let finish: () => void = () => {};
  const download = vi.fn(async () => {
    calls.push("download");
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
  });
  const recordExport = vi.fn(async () => {
    calls.push("record");
  });
  const commands = createEvaluationsUseCases(
    { recordExport },
    {
      getSnapshot: () => ({
        procurements: [procurement],
        vendors: [],
        documents: [],
        snapshots: [],
        events: [],
      }),
      subscribe: () => () => {},
    },
    { download },
  );
  const pending = commands.exportSnapshot(snapshot);
  expect(calls).toEqual(["download"]);
  expect(download).toHaveBeenCalledWith(snapshot, procurement);
  finish();
  await pending;
  expect(calls).toEqual(["download", "record"]);
  expect(recordExport).toHaveBeenCalledWith("old-result");
});
it("preserves the Bank fallback and does not record a failed download", async () => {
  const recordExport = vi.fn();
  const error = new Error("Download failed");
  const download = vi.fn(async () => {
    throw error;
  });
  const commands = createEvaluationsUseCases(
    { recordExport },
    {
      getSnapshot: () => ({
        procurements: [],
        vendors: [],
        documents: [],
        snapshots: [],
        events: [],
      }),
      subscribe: () => () => {},
    },
    { download },
  );
  await expect(commands.exportSnapshot(snapshot)).rejects.toBe(error);
  expect(download).toHaveBeenCalledWith(snapshot, { name: "Bank Data OE", number: "OE-HISTORIS" });
  expect(recordExport).not.toHaveBeenCalled();
});
it("previews a snapshot without downloading or recording an export event", async () => {
  const recordExport = vi.fn();
  const download = vi.fn();
  const bytes = new Uint8Array([1, 2, 3]);
  const previewHEA = vi.fn(async () => bytes);
  const commands = createEvaluationsUseCases(
    { recordExport },
    {
      getSnapshot: () => ({
        procurements: [procurement],
        vendors: [],
        documents: [],
        snapshots: [],
        events: [],
      }),
      subscribe: () => () => {},
    },
    { download, previewHEA },
  );
  expect(await commands.previewHEA(snapshot)).toBe(bytes);
  expect(previewHEA).toHaveBeenCalledWith(snapshot, procurement);
  expect(download).not.toHaveBeenCalled();
  expect(recordExport).not.toHaveBeenCalled();
  await expect(commands.previewHEA({ ...snapshot, module: "BANK" })).rejects.toThrow(
    "Pratinjau laporan HEA belum tersedia",
  );
  expect(previewHEA).toHaveBeenCalledTimes(1);
});

it("captures the selected vendor snapshot while its download is pending", async () => {
  const { priceData, priceProcurement } = await import("../../price-deviation/testing/fixtures");
  const data = priceData(),
    selected = structuredClone(data.snapshots[0]);
  let finish: () => void = () => {};
  const download = vi.fn(
    async () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const recordExport = vi.fn();
  const commands = createEvaluationsUseCases(
    { recordExport },
    {
      getSnapshot: () => ({ ...data, procurements: [priceProcurement], events: [] }),
      subscribe: () => () => {},
    },
    { download },
  );
  const pending = commands.exportSnapshot(selected);
  data.vendors.reverse();
  data.snapshots.reverse();
  finish();
  await pending;
  expect(download).toHaveBeenCalledWith(selected, priceProcurement);
  expect(recordExport).toHaveBeenCalledWith(selected.id);
});
it("rejects ambiguous price ownership before downloading or recording export", async () => {
  const { priceData, priceProcurement } = await import("../../price-deviation/testing/fixtures");
  const data = priceData(),
    download = vi.fn(),
    recordExport = vi.fn();
  const commands = createEvaluationsUseCases(
    { recordExport },
    {
      getSnapshot: () => ({ ...data, procurements: [priceProcurement], events: [] }),
      subscribe: () => () => {},
    },
    { download },
  );
  await expect(commands.exportSnapshot({ ...data.snapshots[0], vendorId: "b" })).rejects.toThrow(
    "Identitas vendor",
  );
  expect(download).not.toHaveBeenCalled();
  expect(recordExport).not.toHaveBeenCalled();
});

describe("Berita Acara download", () => {
  const heaResult = (id: string, status: Snapshot["status"], createdAt: string): Snapshot => ({
    ...snapshot,
    id,
    status,
    createdAt,
    rows: [{ vendorId: "v1", vendorName: "PT Satu", hea: "1500000.5", rank: 1 }],
  });
  const setup = (
    snapshots: Snapshot[],
    downloadBeritaAcara = vi.fn(async () => {}),
    documents: DocumentRecord[] = [],
  ) => {
    const recordExport = vi.fn(async () => {});
    const commands = createEvaluationsUseCases(
      { recordExport },
      {
        getSnapshot: () => ({
          procurements: [{ ...procurement, number: "PRC/2026/1" }],
          vendors: [],
          documents,
          snapshots,
          events: [],
        }),
        subscribe: () => () => {},
      },
      { download: vi.fn(), downloadBeritaAcara },
    );
    return { commands, recordExport, downloadBeritaAcara };
  };

  it("downloads the latest complete Hasil Evaluasi HEA, then records a Berita Acara", async () => {
    const { commands, recordExport, downloadBeritaAcara } = setup([
      heaResult("older", "COMPLETE", "2026-12-01T00:00:00Z"),
      heaResult("latest", "COMPLETE", "2026-12-02T00:00:00Z"),
      { ...heaResult("other", "COMPLETE", "2026-12-03T00:00:00Z"), procurementId: "p2" },
    ]);
    await commands.downloadBeritaAcara("proc");
    expect(downloadBeritaAcara).toHaveBeenCalledWith(
      expect.objectContaining({
        workName: "Procurement",
        functionName: "Asset Operation Kalimantan",
        vendors: [
          {
            name: "PT Satu",
            tkdn: "",
            hea: "Rp1.500.001,00",
            rank: "1",
            primeCost: "",
            totalWithMargin: "",
            rounded: "",
            position: "",
          },
        ],
      }),
      "Berita Acara - PRC-2026-1.docx",
    );
    expect(recordExport).toHaveBeenCalledWith("latest", "BERITA_ACARA");
  });

  it("fills the OE Pembulatan from the confirmed OE of the Pengadaan", async () => {
    const rounded = {
      id: "r1",
      sourceRow: 1,
      level: 0,
      number: "",
      description: "PEMBULATAN",
      descriptionCells: [],
      kind: "TOTAL" as const,
      scope: "COMBINED" as const,
      material: { state: "BLANK" as const, value: null, cell: "E1" },
      services: { state: "VALUE" as const, value: "2000000", cell: "F1" },
      combined: { state: "VALUE" as const, value: "2000000", cell: "F1" },
    };
    const oe: DocumentRecord = {
      id: "oe",
      procurementId: "proc",
      sourceId: "oe",
      name: "OE.xlsx",
      kind: "OE",
      uploadedAt: "2026-12-01T00:00:00Z",
      revision: 1,
      status: "CONFIRMED",
      warnings: [],
      acknowledged: true,
      sources: [],
      groups: [],
      pairs: [],
      published: false,
      ownerEstimate: { candidate: { id: "s", name: "RAB", rows: [rounded], warnings: [] } },
    };
    const { commands, downloadBeritaAcara } = setup(
      [heaResult("latest", "COMPLETE", "2026-12-02T00:00:00Z")],
      undefined,
      [oe],
    );
    await commands.downloadBeritaAcara("proc");
    expect(downloadBeritaAcara).toHaveBeenCalledWith(
      expect.objectContaining({
        oe: { primeCost: "", totalWithMargin: "", rounded: "Rp2.000.000,00" },
      }),
      expect.any(String),
    );
  });

  it("refuses when the latest result is partial, even with an older complete one", async () => {
    const { commands, recordExport, downloadBeritaAcara } = setup([
      heaResult("older", "COMPLETE", "2026-12-01T00:00:00Z"),
      heaResult("latest", "PARTIAL", "2026-12-02T00:00:00Z"),
    ]);
    await expect(commands.downloadBeritaAcara("proc")).rejects.toThrow("lengkap");
    await expect(setup([]).commands.downloadBeritaAcara("proc")).rejects.toThrow("lengkap");
    expect(downloadBeritaAcara).not.toHaveBeenCalled();
    expect(recordExport).not.toHaveBeenCalled();
  });

  it("names a missing writer, not the result, when no Word file can be written", async () => {
    const commands = createEvaluationsUseCases(
      { recordExport: vi.fn() },
      {
        getSnapshot: () => ({
          procurements: [procurement],
          vendors: [],
          documents: [],
          snapshots: [heaResult("latest", "COMPLETE", "2026-12-02T00:00:00Z")],
          events: [],
        }),
        subscribe: () => () => {},
      },
      { download: vi.fn() },
    );
    await expect(commands.downloadBeritaAcara("proc")).rejects.toThrow(
      "Berita Acara belum dapat dibuat.",
    );
  });

  it("does not record a Berita Acara whose file could not be made", async () => {
    const failure = new Error("Berita Acara belum dapat dibuat.");
    const { commands, recordExport } = setup(
      [heaResult("latest", "COMPLETE", "2026-12-02T00:00:00Z")],
      vi.fn(async () => {
        throw failure;
      }),
    );
    await expect(commands.downloadBeritaAcara("proc")).rejects.toBe(failure);
    expect(recordExport).not.toHaveBeenCalled();
  });
});
