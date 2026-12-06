// @vitest-environment node
import { describe, expect, it } from "vitest";
import { beritaAcaraFilename, buildBeritaAcara } from "./berita-acara";
import type { ResultRow, Snapshot } from "../domain/models";

const procurement = {
  name: "Nama Sekarang",
  number: "PRC-2026-099",
  functionName: "HSSE Kalimantan",
};

const row = (vendorName: string, hea: string, rank: number, tkdnCombined?: string): ResultRow => ({
  vendorId: vendorName,
  vendorName,
  hea,
  rank,
  calculation: {
    total: "0",
    tkdnCombined,
    kpb: "0",
    kpj: "0",
    heGoods: "0",
    heServices: "0",
    heCombined: "0",
  },
});

const result = (patch: Partial<Snapshot> = {}): Snapshot => ({
  id: "eval-1",
  procurementId: "proc",
  module: "HEA",
  createdAt: "2026-12-06T01:00:00.000Z",
  status: "COMPLETE",
  rows: [
    row("PT Sigap", "7142732506.9310208255747279", 3, "0.35150684931506849315"),
    row("PT Lembayung", "7049274317.5", 2, "0.36009681881051175657"),
    row("CV Tirta", "7049274317.49999", 2),
    row("PT Arunika", "12345678901.4999", 1, "0.342814710042"),
  ],
  excluded: [],
  inputs: { procurement: { name: "Nama Saat Dihitung" } },
  policy: "",
  actor: null,
  ...patch,
});

describe("Berita Acara content", () => {
  it("names the Pekerjaan as saved in the result and the FPP from the Fungsi Pengadaan", () => {
    const content = buildBeritaAcara(result(), procurement);
    expect(content.workName).toBe("Nama Saat Dihitung");
    expect(content.functionName).toBe("HSSE Kalimantan");
    expect(buildBeritaAcara(result({ inputs: {} }), procurement).workName).toBe("Nama Sekarang");
    expect(
      buildBeritaAcara(result(), { ...procurement, functionName: "  " }).functionName,
    ).toBeUndefined();
  });

  it("lists the Vendors in the order of the result, with Komitmen TKDN, HEA and Peringkat", () => {
    expect(buildBeritaAcara(result(), procurement).vendors).toEqual([
      { name: "PT Sigap", tkdn: "35,15%", hea: "Rp7.142.732.507,00", rank: "3" },
      { name: "PT Lembayung", tkdn: "36,01%", hea: "Rp7.049.274.318,00", rank: "2 (Seri)" },
      // Without a combined TKDN the cell stays empty.
      { name: "CV Tirta", tkdn: "", hea: "Rp7.049.274.317,00", rank: "2 (Seri)" },
      { name: "PT Arunika", tkdn: "34,28%", hea: "Rp12.345.678.901,00", rank: "1" },
    ]);
  });

  it("refuses a Peringkat Parsial and a result other than HEA", () => {
    expect(() => buildBeritaAcara(result({ status: "PARTIAL" }), procurement)).toThrow(
      "Hasil Evaluasi HEA yang lengkap",
    );
    expect(() =>
      buildBeritaAcara(result({ rows: [{ ...row("PT A", "1", 1), hea: undefined }] }), procurement),
    ).toThrow("Hasil Evaluasi HEA yang lengkap");
    expect(() => buildBeritaAcara(result({ module: "PRICE_DEVIATION" }), procurement)).toThrow(
      "Hasil Evaluasi HEA",
    );
  });

  it("names the file after the Nomor Pengadaan", () => {
    expect(beritaAcaraFilename("PRC-2026-099")).toBe("Berita Acara - PRC-2026-099.docx");
    expect(beritaAcaraFilename("001/PPN/2026")).toBe("Berita Acara - 001-PPN-2026.docx");
  });
});
