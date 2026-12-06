// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { beritaAcaraFilename, buildBeritaAcara } from "./berita-acara";
import type { ResultRow, Snapshot } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";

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

/** Without a confirmed OE or Rincian Penawaran every commercial cell is empty. */
const noFigures = { primeCost: "", totalWithMargin: "", rounded: "", position: "" };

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
      { name: "PT Sigap", tkdn: "35,15%", hea: "Rp7.142.732.507,00", rank: "3", ...noFigures },
      {
        name: "PT Lembayung",
        tkdn: "36,01%",
        hea: "Rp7.049.274.318,00",
        rank: "2 (Seri)",
        ...noFigures,
      },
      // Without a combined TKDN the cell stays empty.
      { name: "CV Tirta", tkdn: "", hea: "Rp7.049.274.317,00", rank: "2 (Seri)", ...noFigures },
      { name: "PT Arunika", tkdn: "34,28%", hea: "Rp12.345.678.901,00", rank: "1", ...noFigures },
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

/** A footer line of a recap chain, its figure in the merged Jumlah column. */
const footer = (description: string, value: string) => ({
  id: description,
  sourceRow: 1,
  level: 0,
  number: "",
  description,
  descriptionCells: [],
  kind: "TOTAL" as const,
  scope: "COMBINED" as const,
  material: { state: "BLANK" as const, value: null, cell: "E1" },
  services: { state: "VALUE" as const, value, cell: "F1" },
  combined: { state: "VALUE" as const, value, cell: "F1" },
});
/** Synthetic figures, in the order Prime Cost, Total + K&R, Pembulatan. */
const chain = (primeCost: string, totalWithMargin: string, rounded: string) => ({
  id: "sheet",
  name: "RAB",
  warnings: [],
  rows: [
    footer("TOTAL SUB JUMLAH", primeCost),
    footer("KEUNTUNGAN & RESIKO", "1"),
    footer("TOTAL + KEUNTUNGAN & RESIKO", totalWithMargin),
    footer("PEMBULATAN", rounded),
  ],
});
const document = (
  kind: "OE" | "OFFER",
  figures: [string, string, string],
  patch: Partial<DocumentRecord> = {},
): DocumentRecord => {
  const table = { candidate: chain(...figures) };
  return {
    id: `${kind}-${patch.vendorId ?? "oe"}`,
    procurementId: "proc",
    sourceId: "src",
    name: `${kind}.xlsx`,
    kind,
    uploadedAt: "2026-12-05T00:00:00.000Z",
    revision: 1,
    status: "CONFIRMED",
    warnings: [],
    acknowledged: true,
    sources: [],
    groups: [],
    pairs: [],
    published: false,
    ...(kind === "OE"
      ? { ownerEstimate: table }
      : { offerSpreadsheet: { ...table, status: "CONFIRMED", acknowledged: true } }),
    ...patch,
  };
};
const oe = (patch: Partial<DocumentRecord> = {}) =>
  document("OE", ["5000000000", "5500000000.5", "5500000000"], patch);
const offer = (vendorId: string, rounded: string, patch: Partial<DocumentRecord> = {}) =>
  document("OFFER", ["4000000000.125", "4400000000.135", rounded], { vendorId, ...patch });

describe("Berita Acara commercial figures", () => {
  afterEach(() => vi.restoreAllMocks());
  const twoVendors = () =>
    result({ rows: [row("PT Sigap", "7142732506.9", 2), row("PT Arunika", "6944439253.8", 1)] });
  const figures = (documents: DocumentRecord[], snapshot = twoVendors()) => {
    const content = buildBeritaAcara(snapshot, procurement, documents);
    return {
      oe: content.oe,
      vendors: content.vendors.map(({ primeCost, totalWithMargin, rounded, position }) => ({
        primeCost,
        totalWithMargin,
        rounded,
        position,
      })),
    };
  };

  it("fills the OE and every Vendor from the confirmed OE and Rincian Penawaran", () => {
    expect(
      figures([oe(), offer("PT Sigap", "5600000000"), offer("PT Arunika", "4400000000")]),
    ).toEqual({
      oe: {
        primeCost: "Rp5.000.000.000,00",
        totalWithMargin: "Rp5.500.000.000,50",
        rounded: "Rp5.500.000.000,00",
      },
      vendors: [
        {
          primeCost: "Rp4.000.000.000,13",
          totalWithMargin: "Rp4.400.000.000,14",
          rounded: "Rp5.600.000.000,00",
          position: "Diatas",
        },
        {
          primeCost: "Rp4.000.000.000,13",
          totalWithMargin: "Rp4.400.000.000,14",
          rounded: "Rp4.400.000.000,00",
          position: "Dibawah",
        },
      ],
    });
  });

  it("compares the full Pembulatan, and leaves the cell empty when they are equal", () => {
    const { vendors } = figures([
      oe(),
      offer("PT Sigap", "5500000000.004"),
      offer("PT Arunika", "5500000000"),
    ]);
    // Printed as Rp5.500.000.000,00 yet above the OE.
    expect(vendors.map((v) => [v.rounded, v.position])).toEqual([
      ["Rp5.500.000.000,00", "Diatas"],
      ["Rp5.500.000.000,00", ""],
    ]);
  });

  it("leaves the OE column and Dibawah/Diatas empty without a confirmed OE", () => {
    const empty = { primeCost: "", totalWithMargin: "", rounded: "" };
    for (const documents of [
      [offer("PT Sigap", "1000")],
      [oe({ status: "REVIEW_REQUIRED" }), offer("PT Sigap", "1000")],
      [oe({ supersededBy: "OE-2" }), offer("PT Sigap", "1000")],
      [oe({ procurementId: "lain" }), offer("PT Sigap", "1000")],
    ]) {
      const { oe: column, vendors } = figures(documents);
      expect(column).toEqual(empty);
      expect(vendors[0]).toMatchObject({ rounded: "Rp1.000,00", position: "" });
    }
  });

  it("leaves a Vendor without a confirmed Rincian Penawaran empty, the others filled", () => {
    for (const sigap of [
      [],
      [offer("PT Sigap", "1000", { status: "REVIEW_REQUIRED" })],
      [
        offer("PT Sigap", "1000", {
          offerSpreadsheet: {
            candidate: chain("1", "2", "3"),
            status: "REVIEW_REQUIRED",
            acknowledged: false,
          },
        }),
      ],
      [offer("PT Sigap", "1000", { removedAt: "2026-12-06T00:00:00.000Z" })],
    ]) {
      const { vendors } = figures([oe(), ...sigap, offer("PT Arunika", "4400000000")]);
      expect(vendors[0]).toEqual(noFigures);
      expect(vendors[1].rounded).toBe("Rp4.400.000.000,00");
    }
  });

  it("uses the latest Rincian Penawaran of a Vendor and its reviewed table", () => {
    const reviewed = offer("PT Sigap", "3000", {
      id: "baru",
      uploadedAt: "2026-12-06T00:00:00.000Z",
    });
    reviewed.offerSpreadsheet!.reviewed = chain("1", "2", "2500.5");
    expect(figures([offer("PT Sigap", "1000"), reviewed]).vendors[0].rounded).toBe("Rp2.500,50");
  });

  it("empties only the column of a file that cannot be read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = offer("PT Sigap", "1000");
    Object.defineProperty(broken, "offerSpreadsheet", {
      get: () => {
        throw new Error("rusak");
      },
    });
    const { oe: column, vendors } = figures([oe(), broken, offer("PT Arunika", "4400000000")]);
    expect(column.rounded).toBe("Rp5.500.000.000,00");
    expect(vendors[0]).toEqual(noFigures);
    expect(vendors[1].position).toBe("Dibawah");
    expect(warn).toHaveBeenCalled();
  });

  it("still makes the Berita Acara when the documents cannot be read at all", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const content = buildBeritaAcara(
      twoVendors(),
      procurement,
      null as unknown as DocumentRecord[],
    );
    expect(content.oe).toEqual({ primeCost: "", totalWithMargin: "", rounded: "" });
    expect(content.vendors[1]).toMatchObject({ hea: "Rp6.944.439.254,00", ...noFigures });
    expect(warn).toHaveBeenCalled();
  });

  it("shrinks the font for commercial figures wider than any HEA", () => {
    // Four Vendors fit their HEA at 9 pt; the narrower Rincian column does not fit a Total + K&R
    // above Rp10 M, nor the OE at 9 pt.
    const four = result({
      rows: ["A", "B", "C", "D"].map((name, i) => row(name, "7142732506.9", i + 1)),
    });
    const layout = (documents: DocumentRecord[], snapshot = four) => {
      const { size, splitRp, splitTitle } = buildBeritaAcara(
        snapshot,
        procurement,
        documents,
      ).table;
      return { size, splitRp, splitTitle };
    };
    expect(layout([])).toEqual({ size: 18, splitRp: false, splitTitle: false });
    expect(layout([document("OFFER", ["1", "10234567890.4", "1"], { vendorId: "A" })])).toEqual({
      size: 15,
      splitRp: false,
      splitTitle: false,
    });
    // The OE Pembulatan in the Aspek Komersial label puts its Rp on a line of its own rather
    // than shrinking the table.
    expect(layout([oe()])).toEqual({ size: 16, splitRp: false, splitTitle: true });
    expect(layout([oe()], twoVendors())).toEqual({ size: 18, splitRp: false, splitTitle: false });
  });
});
