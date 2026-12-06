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
    expect(() => buildBeritaAcara(result({ rows: [] }), procurement)).toThrow("lengkap");
    expect(() => buildBeritaAcara(result({ module: "PRICE_DEVIATION" }), procurement)).toThrow(
      "Hasil Evaluasi HEA",
    );
  });

  it("names the file after the Nomor Pengadaan", () => {
    expect(beritaAcaraFilename("PRC-2026-099")).toBe("Berita Acara - PRC-2026-099.docx");
    expect(beritaAcaraFilename("001/PPN/2026")).toBe("Berita Acara - 001-PPN-2026.docx");
  });
});

describe("Berita Acara tables with a column per Vendor", () => {
  // HEA of the synthetic Pengadaan "Perbaikan Sistem Proteksi Kebakaran" (six Vendors), plus two
  // made-up Vendors, one above Rp10 M.
  const six = [
    "7142732506.9310208255747279",
    "7049274317.0042392840320301",
    "7365622296.9726093224411340",
    "7152779612.7212362480563824",
    "6944439253.8252311513221507",
    "8115000000",
  ];
  const under10 = "9876543210.6";
  const over10 = "10234567890.4";
  const layoutOf = (heas: string[]) =>
    buildBeritaAcara(
      result({ rows: heas.map((hea, i) => row(`PT ${i + 1}`, hea, i + 1)) }),
      procurement,
    ).table;

  it("shrinks the font until the widest HEA fits one line, then moves Rp to its own line", () => {
    const fit = (heas: string[]) => {
      const { size, splitRp } = layoutOf(heas);
      return { size, splitRp };
    };
    expect(fit(six.slice(0, 3))).toEqual({ size: 18, splitRp: false });
    expect(fit(six.slice(0, 4))).toEqual({ size: 18, splitRp: false });
    expect(fit(six.slice(0, 5))).toEqual({ size: 15, splitRp: false });
    expect(fit(six)).toEqual({ size: 12, splitRp: false });
    expect(fit([...six, under10])).toEqual({ size: 12, splitRp: true });
    expect(fit([...six, under10, over10])).toEqual({ size: 10, splitRp: true });
  });

  it("narrows the label columns and cell margins past three Vendors", () => {
    expect(layoutOf(six.slice(0, 3))).toMatchObject({
      margin: 50,
      recap: { number: 400, label: 2200, vendor: 2142 },
      detail: { label: 1500, column: 1882 },
    });
    expect(layoutOf(six)).toMatchObject({
      margin: 30,
      recap: { number: 400, label: 1500, vendor: 1188 },
      detail: { label: 1300, column: 1104 },
    });
    expect(layoutOf([...six, under10, over10])).toMatchObject({
      margin: 30,
      recap: { number: 400, label: 1300, vendor: 916 },
      detail: { label: 1100, column: 881 },
    });
  });
});
