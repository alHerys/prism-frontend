import { expect, it } from "vitest";
import type { Snapshot } from "../domain/models";
import { buildAuditReport } from "./audit-report";

it("projects stored audit values in insertion order without financial conversion", () => {
  const snapshot: Snapshot = {
    id: "audit-synthetic",
    procurementId: "synthetic",
    module: "BANK",
    actor: null,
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

it("labels a Form A5 Komponen Biaya table in the source trail with its printed terms", () => {
  const table = {
    goods: [{ name: "Material sintetis", domestic: "300", foreign: "400", total: "700" }],
    services: [],
    printed: {
      goods: { domestic: "300", foreign: "400", total: "700" },
      services: { domestic: "0", foreign: "0", total: "0" },
      combined: { domestic: "300", foreign: "400", total: "700" },
      offerTotal: "705",
    },
  };
  const snapshot: Snapshot = {
    id: "audit-a5",
    procurementId: "synthetic",
    module: "HEA",
    actor: null,
    createdAt: "2026-10-01T10:00:00Z",
    status: "COMPLETE",
    policy: "synthetic-policy",
    rows: [],
    excluded: [],
    inputs: { documents: [{ reviewed: { knb: "5", komponen_biaya: table } }], total: "9" },
  };
  const trail = buildAuditReport(snapshot, { name: "Synthetic", number: "SYN-1" })[3].rows;
  const table_ = "Dokumen / 1 / Nilai review / Komponen Biaya";
  expect(trail).toEqual([
    ["Dokumen / 1 / Nilai review / Komponen bukan biaya (Rp)", "5"],
    [`${table_} / Barang / 1 / Nama`, "Material sintetis"],
    [`${table_} / Barang / 1 / Biaya Dalam Negeri (Rp)`, "300"],
    [`${table_} / Barang / 1 / Biaya Luar Negeri (Rp)`, "400"],
    [`${table_} / Barang / 1 / Biaya Total (Rp)`, "700"],
    [`${table_} / Total tercetak / Barang / Biaya Dalam Negeri (Rp)`, "300"],
    [`${table_} / Total tercetak / Barang / Biaya Luar Negeri (Rp)`, "400"],
    [`${table_} / Total tercetak / Barang / Biaya Total (Rp)`, "700"],
    [`${table_} / Total tercetak / Jasa / Biaya Dalam Negeri (Rp)`, "0"],
    [`${table_} / Total tercetak / Jasa / Biaya Luar Negeri (Rp)`, "0"],
    [`${table_} / Total tercetak / Jasa / Biaya Total (Rp)`, "0"],
    [`${table_} / Total tercetak / Jumlah barang dan jasa / Biaya Dalam Negeri (Rp)`, "300"],
    [`${table_} / Total tercetak / Jumlah barang dan jasa / Biaya Luar Negeri (Rp)`, "400"],
    [`${table_} / Total tercetak / Jumlah barang dan jasa / Biaya Total (Rp)`, "700"],
    [`${table_} / Total tercetak / Jumlah Nilai Penawaran (Rp)`, "705"],
    // Outside the table, other fields keep their own labels.
    ["total", "9"],
  ]);
});
