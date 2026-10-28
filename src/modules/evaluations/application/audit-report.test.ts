import { expect, it } from "vitest";
import type { Snapshot } from "../domain/models";
import { buildAuditReport } from "./audit-report";

it("projects stored audit values in insertion order without financial conversion", () => {
  const snapshot: Snapshot = {
    id: "audit-synthetic",
    procurementId: "synthetic",
    module: "BANK",
    createdAt: "2026-10-01T10:00:00Z",
    status: "PARTIAL",
    policy: "synthetic-policy",
    rows: [
      { source: "Source A", offer: "0", deviation: ".25" },
      { offer: "1234567890.1234567890123456789", unit: "m" },
    ],
    excluded: ["Pending review"],
    inputs: {
      values: { confirmed: false, missing: undefined, empty: null },
      references: [{ selected: true, price: "0" }],
    },
  };
  const original = JSON.stringify(snapshot);
  const report = buildAuditReport(snapshot, { name: "Synthetic", number: "SYN-1" });
  expect(report.map((sheet) => sheet.name)).toEqual([
    "Keterangan",
    "Ringkasan",
    "Rincian",
    "Jejak Sumber",
  ]);
  expect(report[2]).toEqual({
    name: "Rincian",
    headers: ["Sumber", "Harga penawaran (Rp)", "Satuan"],
    rows: [
      ["Source A", "0", ""],
      ["", "1234567890.1234567890123456789", "m"],
    ],
  });
  expect(report[3].rows).toEqual([
    ["Nilai / Terkonfirmasi", "Tidak"],
    ["Nilai / missing", ""],
    ["Nilai / empty", ""],
    ["Referensi historis / 1 / Terpilih", "Ya"],
    ["Referensi historis / 1 / Harga satuan (Rp)", "0"],
    ["Sumber hasil 1", "Source A"],
  ]);
  expect(report[1].rows).toEqual([
    ["Jumlah hasil", "2"],
    ["Belum dievaluasi", "1"],
    ["Pengecualian 1", "Pending review"],
  ]);
  expect(JSON.stringify(snapshot)).toBe(original);
  expect(
    buildAuditReport({ ...snapshot, rows: [], inputs: undefined }, { name: "", number: "" })[2],
  ).toEqual({ name: "Rincian", headers: ["Hasil"], rows: [] });
});
