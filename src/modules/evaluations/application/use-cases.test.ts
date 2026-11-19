// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createEvaluationsUseCases } from "./use-cases";
import type { Snapshot } from "../domain/models";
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
