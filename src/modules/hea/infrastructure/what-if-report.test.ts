// @vitest-environment node
import { expect, it } from "vitest";
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { readFile, writeFile } from "node:fs/promises";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../testing/application";
import { buildWhatIfReport, whatIfReportFilename } from "../application/what-if-report";
import type { ScenarioListing, WhatIfWorkspace } from "../application/what-if";
import { pertaminaLogo } from "./pertamina-logo";
import { renderWhatIfPdf } from "./what-if-pdf";

const dewi = { accountId: "akun-dewi", name: "Dewi Anggraini" };
const bayu = { accountId: "akun-bayu", name: "Bayu Pratama" };

/** The What-if of the example Pengadaan, its Titik Awal calculated by Dewi on 3 Desember. */
function simulation() {
  const runtime = createLocalRuntime(true, true);
  const { commands, queries } = createTestApplication(runtime).hea;
  const procurement = runtime.procurement.queries
    .getSnapshot()
    .procurements.find((item) => item.id === "proc-pipa-penyalur")!;
  const opened = commands.whatIf.open(queries.getSnapshot().snapshots, procurement.id);
  if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");
  const titikAwal: WhatIfWorkspace = {
    ...opened.workspace,
    titikAwal: { ...opened.workspace.titikAwal, createdAt: "2026-12-03T06:20:00Z", actor: dewi },
  };
  // PT Tanjung Arus Pipindo, second at the Titik Awal, moves to its Harga Target for peringkat 1.
  const moved = commands.whatIf.applyTarget(titikAwal, titikAwal.vendors[1].id, 1)!.workspace;
  return { commands, procurement, titikAwal, moved };
}

/**
 * PT Tanjung Arus Pipindo with its Bahan Baku Biaya Dalam Negeri typed as Rp1.200.000.000, then its
 * TKDN jasa typed as 45% with Biaya Luar Negeri adjusting.
 */
function typedTkdn() {
  const { commands, procurement, titikAwal } = simulation();
  const vendorId = "vendor-tanjung-arus";
  const cell = commands.whatIf.edit(titikAwal, {
    vendorId,
    cell: { kind: "line", section: "goods", index: 0, column: "domestic" },
    text: "1.200.000.000",
  });
  if (!("workspace" in cell)) throw new Error(cell.error);
  const tkdn = commands.whatIf.editTkdn(cell.workspace, {
    vendorId,
    section: "services",
    text: "45",
    adjust: "foreign",
  });
  if (!("workspace" in tkdn)) throw new Error(tkdn.error);
  return { commands, procurement, typed: tkdn.workspace };
}

/** The lines of text drawn on each page of a PDF, in drawing order. */
async function pageTexts(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
    const source = streams
      .map((ref) => pdf.context.lookup(ref!) as PDFRawStream)
      .map((stream) => new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode()))
      .join("\n");
    return [...source.matchAll(/<([0-9A-Fa-f]*)> Tj/g)].map(([, hex]) =>
      String.fromCharCode(...(hex.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16))),
    );
  });
}

const printed = { printedAt: "2026-12-06T09:40:00Z", timeZone: "Asia/Makassar" };

it("tells the reader which Titik Awal the simulation starts from and how every Vendor moved", () => {
  const { procurement, moved } = simulation();
  const report = buildWhatIfReport({ workspace: moved, procurement, printedBy: bayu, ...printed });
  expect(report.title).toBe("Hasil Simulasi What-if");
  expect(report.facts).toEqual([
    ["Pengadaan", "Penggantian Pipa Penyalur BBM Terminal"],
    ["Nomor Pengadaan", "PRC-2026-009"],
    ["Titik Awal", "Hasil Evaluasi HEA 3 Des 2026, 14.20 WITA"],
    ["Dihitung oleh", "Dewi Anggraini"],
    ["Preferensi barang", "11% (ambang TKDN 25%)"],
    ["Preferensi jasa", "7% (ambang TKDN 30%)"],
  ]);
  const [{ heading, table: ranking }] = report.sections;
  expect(heading).toBe("HEA dan Peringkat Vendor");
  expect(ranking!.columns.map((column) => column.label)).toEqual([
    "Peringkat Simulasi",
    "Vendor",
    "HEA Titik Awal",
    "HEA Simulasi",
    "Selisih HEA",
    "Peringkat Titik Awal",
  ]);
  // In simulated rank order; the Vendors nobody changed keep their HEA.
  expect(ranking!.rows.map((row) => [row[0], row[1], row[2], row[4], row[5]])).toEqual([
    ["1", "PT Tanjung Arus Pipindo", "Rp5.784.728.897", expect.stringMatching(/^−Rp/), "2"],
    ["2", "CV Lintang Pesisir Mekanikal", "Rp5.756.453.829", "Rp0", "1"],
    ["3", "PT Bumi Kenanga Rekayasa", "Rp6.145.076.416", "Rp0", "3"],
    ["4", "PT Selat Baruna Konstruksi", "Rp6.245.764.621", "Rp0", "4"],
  ]);
  expect(report.footer).toBe(
    "Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak 6 Des 2026, 17.40 WITA oleh Bayu Pratama",
  );
});

it("shows how each changed Vendor moved and only the Komponen Biaya that changed", () => {
  const { procurement, typed } = typedTkdn();
  const report = buildWhatIfReport({ workspace: typed, procurement, printedBy: bayu, ...printed });
  const [, changed, components, ...rest] = report.sections;
  expect(rest).toEqual([]);

  expect(changed.heading).toBe("Vendor yang diubah");
  expect(changed.table!.columns.map((column) => [column.group, column.label])).toEqual([
    [undefined, "Vendor"],
    ["Jumlah Nilai Penawaran", "Titik Awal"],
    ["Jumlah Nilai Penawaran", "Simulasi"],
    ["Jumlah Nilai Penawaran", "Selisih"],
    ["TKDN barang", "Titik Awal"],
    ["TKDN barang", "Simulasi"],
    ["TKDN jasa", "Titik Awal"],
    ["TKDN jasa", "Simulasi"],
  ]);
  // Worked out by hand: Biaya Luar Negeri jasa becomes 784.980.924 × (1 − r) ÷ r, r = 45% + the
  // Titik Awal share of Biaya Dalam Negeri jasa − 36,4%.
  expect(changed.table!.rows).toEqual([
    [
      "PT Tanjung Arus Pipindo",
      "Rp6.003.232.000",
      "Rp5.693.348.053",
      "−Rp309.883.947 (−5,16%)",
      "41,80%",
      "43,34%",
      "36,40%",
      "45,00%",
    ],
  ]);

  expect(components.heading).toBe("Komponen Biaya yang berubah · PT Tanjung Arus Pipindo");
  expect(components.table!.columns.map((column) => [column.group, column.label])).toEqual([
    [undefined, "Komponen Biaya (Rp)"],
    ["Titik Awal", "Dalam Negeri"],
    ["Titik Awal", "Luar Negeri"],
    ["Titik Awal", "Total"],
    ["Simulasi", "Dalam Negeri"],
    ["Simulasi", "Luar Negeri"],
    ["Simulasi", "Total"],
  ]);
  const rows = components.table!.rows;
  // Barang Jadi / Peralatan did not change, so it is left out.
  expect(rows.map((row) => row[0])).toEqual([
    "Bahan Baku / Material Langsung",
    "Sub jumlah barang (HPB)",
    "Manajemen Proyek dan Perekayasaan",
    "Alat Kerja dan Fasilitas Kerja",
    "Konstruksi dan Fabrikasi",
    "Jasa Umum",
    "Sub jumlah jasa (HPJ)",
  ]);
  expect(rows[0]).toEqual([
    "Bahan Baku / Material Langsung",
    "1.097.745.000",
    "1.303.337.000",
    "2.401.082.000",
    "1.200.000.000",
    "1.303.337.000",
    "2.503.337.000",
  ]);
  expect(rows[6]).toEqual([
    "Sub jumlah jasa (HPJ)",
    "784.980.924",
    "1.371.560.076",
    "2.156.541.000",
    "784.980.924",
    "959.421.129",
    "1.744.402.053",
  ]);
  expect(components.table!.summaryRows).toEqual([1, 6]);
  expect(components.lines).toEqual(["TKDN jasa diketik 45,00% (Biaya Luar Negeri menyesuaikan)"]);
});

it("names what adjusted to each TKDN typed", () => {
  const { commands, procurement, titikAwal } = simulation();
  const vendorId = "vendor-tanjung-arus";
  const goods = commands.whatIf.editTkdn(titikAwal, {
    vendorId,
    section: "goods",
    text: "50",
    adjust: "total",
  });
  if (!("workspace" in goods)) throw new Error(goods.error);
  const services = commands.whatIf.editTkdn(goods.workspace, {
    vendorId,
    section: "services",
    text: "40,5",
    adjust: "domestic",
  });
  if (!("workspace" in services)) throw new Error(services.error);
  const report = buildWhatIfReport({
    workspace: services.workspace,
    procurement,
    printedBy: bayu,
    ...printed,
  });
  expect(report.sections.at(-1)?.lines).toEqual([
    "TKDN barang diketik 50,00% (Biaya Total tetap)",
    "TKDN jasa diketik 40,50% (Biaya Dalam Negeri menyesuaikan)",
  ]);
});

it("leaves out a typed TKDN that the edits before it no longer reach", () => {
  const { commands, procurement, titikAwal } = simulation();
  const vendorId = "vendor-tanjung-arus";
  const step = (outcome: ReturnType<typeof commands.whatIf.edit>) => {
    if (!("workspace" in outcome)) throw new Error(outcome.error);
    return outcome.workspace;
  };
  const alatKerja = { kind: "line", section: "services", index: 1, column: "foreign" } as const;
  let workspace = step(
    commands.whatIf.edit(titikAwal, {
      vendorId,
      cell: { kind: "subtotal", section: "services", column: "foreign" },
      text: "0",
    }),
  );
  workspace = step(
    commands.whatIf.edit(workspace, { vendorId, cell: alatKerja, text: "10.000.000" }),
  );
  workspace = step(
    commands.whatIf.editTkdn(workspace, {
      vendorId,
      section: "services",
      text: "80",
      adjust: "total",
    }),
  );
  // Every Biaya Luar Negeri jasa is Rp0 again, so TKDN jasa 80% cannot be reached.
  workspace = commands.whatIf.resetCell(workspace, vendorId, alatKerja);
  expect(workspace.vendors[1].unreached).toEqual(["tkdn:services"]);

  const report = buildWhatIfReport({ workspace, procurement, printedBy: bayu, ...printed });
  const components = report.sections.at(-1)!;
  expect(components.heading).toBe("Komponen Biaya yang berubah · PT Tanjung Arus Pipindo");
  expect(components.table!.rows.at(-1)![0]).toBe("Sub jumlah jasa (HPJ)");
  expect(components.lines).toBeUndefined();
});

it("uses the HPB and HPJ rows for a Vendor without Komponen Biaya, and writes a changed KNB", () => {
  const { commands, procurement, titikAwal } = simulation();
  const vendorId = "vendor-tanjung-arus";
  const bare = (form: WhatIfWorkspace["vendors"][number]["form"]) => ({
    ...form,
    withoutComponents: true,
    goods: [],
    services: [],
  });
  const start = commands.whatIf.simulate(
    {
      ...titikAwal,
      vendors: titikAwal.vendors.map((vendor) =>
        vendor.id === vendorId
          ? { ...vendor, form: bare(vendor.form), titikAwalForm: bare(vendor.titikAwalForm) }
          : vendor,
      ),
    },
    [],
  );
  const workspace = commands.whatIf.simulate(start, [
    {
      vendorId,
      cell: { kind: "subtotal", section: "goods", column: "total" },
      value: "3500000000",
    },
    { vendorId, cell: { kind: "knb" }, value: "100000000" },
  ]);
  const report = buildWhatIfReport({ workspace, procurement, printedBy: bayu, ...printed });
  const components = report.sections.find((section) =>
    section.heading.startsWith("Komponen Biaya yang berubah"),
  )!;
  expect(components.table!.rows.map((row) => [row[0], row[3], row[6]])).toEqual([
    ["Barang (HPB)", "3.751.691.000", "3.500.000.000"],
    ["Komponen Bukan Biaya (KNB)", "95.000.000", "100.000.000"],
  ]);
  expect(components.table!.rows[1]).toEqual([
    "Komponen Bukan Biaya (KNB)",
    "",
    "",
    "95.000.000",
    "",
    "",
    "100.000.000",
  ]);
  expect(components.table!.summaryRows).toEqual([0]);
  expect(components.lines).toBeUndefined();
});

it("writes the Harga Target shown, but not one already applied", () => {
  const { commands, procurement, titikAwal, moved } = simulation();
  const vendorId = "vendor-tanjung-arus";
  const shown = (workspace: WhatIfWorkspace, rank: number) =>
    buildWhatIfReport({
      workspace,
      procurement,
      printedBy: bayu,
      ...printed,
      target: { vendorId, rank, value: commands.whatIf.target(workspace, vendorId, rank) },
    }).sections.find((section) => section.heading === "Harga Target");

  // Terapkan of the same Harga Target gives Rp5.973.871.082: 29.360.918 ÷ 6.003.232.000 = 0,49%.
  expect(shown(titikAwal, 1)?.lines).toEqual([
    "PT Tanjung Arus Pipindo ke peringkat 1: Jumlah Nilai Penawaran Rp6.003.232.000 menjadi Rp5.973.871.082 (−0,49%).",
  ]);
  // Once applied, the Vendor holds peringkat 1 and the change shows among the changed Vendors.
  expect(shown(moved, 1)).toBeUndefined();
  expect(
    buildWhatIfReport({
      workspace: moved,
      procurement,
      printedBy: bayu,
      ...printed,
      target: { vendorId, rank: 1, value: { status: "unreachable", reason: "knb" } },
    }).sections.find((section) => section.heading === "Harga Target")?.lines,
  ).toEqual([
    "PT Tanjung Arus Pipindo ke peringkat 1: tidak tercapai, KNB sudah melebihi HEA Vendor di peringkat ini.",
  ]);
});

it("writes a Skenario Tersimpan made from an older Hasil Evaluasi with who saved it and its note", async () => {
  const { commands, procurement, typed } = typedTkdn();
  const note = "Bila harga ≥ Rp6 M → potong 3%\nBaris kedua 😀";
  const draft = commands.whatIf.scenarioDraft(typed, { name: "TKDN jasa Tanjung 45%", note });
  const listing: ScenarioListing = {
    scenario: { ...draft, id: "skenario-1", savedAt: "2026-12-05T02:05:00Z", actor: dewi },
    old: true,
    leaders: [],
  };
  const vendorId = "vendor-bumi-kenanga";
  const report = buildWhatIfReport({
    workspace: listing.scenario.simulation,
    procurement,
    printedBy: bayu,
    ...printed,
    scenario: listing,
    // The Harga Target as saved, of the Vendor and rank shown.
    target: { vendorId, rank: 1, value: listing.scenario.targets[vendorId][0] },
  });
  expect(report.facts.slice(0, 7)).toEqual([
    ["Pengadaan", "Penggantian Pipa Penyalur BBM Terminal"],
    ["Nomor Pengadaan", "PRC-2026-009"],
    ["Skenario Tersimpan", "TKDN jasa Tanjung 45%\nDibuat dari Hasil Evaluasi lama"],
    ["Catatan", note],
    ["Disimpan", "5 Des 2026, 10.05 WITA"],
    ["Disimpan oleh", "Dewi Anggraini"],
    ["Titik Awal", "Hasil Evaluasi HEA 3 Des 2026, 14.20 WITA"],
  ]);
  expect(report.sections.at(-1)?.lines?.[0]).toMatch(
    /^PT Bumi Kenanga Rekayasa ke peringkat 1: Jumlah Nilai Penawaran Rp6\.428\.784\.000 menjadi Rp/,
  );

  const bytes = await renderWhatIfPdf(report);
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if-scenario-old.pdf`, bytes);
  const [lines] = await pageTexts(bytes);
  expect(lines).toEqual(
    expect.arrayContaining([
      "Dibuat dari Hasil Evaluasi lama",
      "Bila harga >= Rp6 M ke potong 3%",
      "Baris kedua ?",
    ]),
  );
});

it("writes the simulation as an A4 portrait PDF", async () => {
  const { commands, procurement, typed } = typedTkdn();
  const vendorId = "vendor-bumi-kenanga";
  const bytes = await commands.previewWhatIf({
    workspace: typed,
    procurement,
    printedBy: bayu,
    ...printed,
    target: { vendorId, rank: 1, value: commands.whatIf.target(typed, vendorId, 1) },
  });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getTitle()).toBe("Hasil Simulasi What-if");
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if.pdf`, bytes);
});

it("continues a long PDF over pages without cutting a row, with the head and footer on every page", async () => {
  const { commands, procurement, typed } = typedTkdn();
  // Every Vendor cuts its sub jumlah barang and jasa by 3%, so every Komponen Biaya changes.
  let workspace = typed;
  for (const vendor of typed.vendors)
    for (const section of ["goods", "services"] as const) {
      const outcome = commands.whatIf.edit(workspace, {
        vendorId: vendor.id,
        cell: { kind: "subtotal", section, column: "total" },
        percent: "-3",
      });
      if (!("workspace" in outcome)) throw new Error(outcome.error);
      workspace = outcome.workspace;
    }
  // Six times as many Vendors, each copy changed the same way.
  const copies = [1, 2, 3, 4, 5, 6];
  const copy = <T extends { vendorId: string; vendorName?: string }>(rows: readonly T[]) =>
    copies.flatMap((n) =>
      rows.map((row) => ({
        ...row,
        vendorId: `${row.vendorId}-${n}`,
        ...(row.vendorName && { vendorName: `${row.vendorName} ${n}` }),
      })),
    );
  const many: WhatIfWorkspace = {
    ...workspace,
    titikAwal: { ...workspace.titikAwal, results: copy(workspace.titikAwal.results) },
    vendors: copies.flatMap((n) =>
      workspace.vendors.map((vendor) => ({
        ...vendor,
        id: `${vendor.id}-${n}`,
        name: `${vendor.name} ${n}`,
      })),
    ),
    results: copy(workspace.results),
    edits: copy(workspace.edits),
  };
  const report = buildWhatIfReport({ workspace: many, procurement, printedBy: bayu, ...printed });
  const bytes = await renderWhatIfPdf(report);
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if-long.pdf`, bytes);
  const pages = await pageTexts(bytes);
  expect(pages.length).toBeGreaterThan(3);
  const headings = report.sections.map((section) => section.heading);
  pages.forEach((lines, index) => {
    expect(lines).toContain(
      "Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak 6 Des 2026, 17.40 WITA oleh Bayu Pratama",
    );
    expect(lines).toContain(`Halaman ${index + 1} dari ${pages.length}`);
    // Each page goes on with a heading, or with the head of the table it continues.
    if (index > 0)
      expect([...headings, "Peringkat Simulasi", "Vendor", "Komponen Biaya (Rp)"]).toContain(
        lines[0],
      );
  });
  // Every Vendor's table is written once, its rows whole: one Sub jumlah jasa each.
  const text = pages.flat();
  for (const vendor of many.vendors)
    expect(
      text.filter((line) => line === `Komponen Biaya yang berubah · ${vendor.name}`),
    ).toHaveLength(1);
  expect(text.filter((line) => line === "Sub jumlah jasa (HPJ)")).toHaveLength(24);
  expect(text.filter((line) => line === "Jasa Umum")).toHaveLength(24);
  expect(pages[0]).toContain("HASIL SIMULASI WHAT-IF");
  expect(pages[1]).not.toContain("HASIL SIMULASI WHAT-IF");
});

it("writes names with characters Helvetica lacks instead of failing the PDF", async () => {
  const { procurement, moved } = simulation();
  const odd: WhatIfWorkspace = {
    ...moved,
    results: moved.results.map((row, index) =>
      index === 0
        ? {
            ...row,
            vendorName:
              "PT Śrī − Teknik ≥ Abadi → Jaya\u202fNusantara 株式会社 Konsorsium Pembangunan Pipa Penyalur Bahan Bakar Minyak",
          }
        : row,
    ),
  };
  const report = buildWhatIfReport({
    workspace: odd,
    procurement: { ...procurement, name: "Pipa ≤ 12\u2009inci" },
    printedBy: { accountId: "akun-x", name: "Łukasz" },
    ...printed,
  });
  const bytes = await renderWhatIfPdf(report);
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if-characters.pdf`, bytes);
  const [lines] = await pageTexts(bytes);
  expect(lines).toContain("Pipa <= 12 inci");
  expect(lines.join(" ")).toContain("PT ?r? - Teknik >= Abadi ke Jaya Nusantara ????");
  expect(lines).toContain("-Rp28.275.068");
  expect(lines.join(" ")).toContain("oleh ?ukasz");
});

it("names the file after the Pengadaan and the day printed in the Profil time zone", () => {
  expect(
    whatIfReportFilename({ number: "PRC/2026 009" }, "2026-12-06T17:30:00Z", "Asia/Jakarta"),
  ).toBe("What-if-PRC-2026-009-2026-12-07.pdf");
  expect(
    whatIfReportFilename({ number: "PRC-2026-009" }, "2026-12-06T17:30:00Z", "Europe/London"),
  ).toBe("What-if-PRC-2026-009-2026-12-06.pdf");
});

it("draws the Pertamina logo from the paths of public/pertamina.svg", async () => {
  const svg = await readFile(new URL("../../../../public/pertamina.svg", import.meta.url), "utf8");
  const paths = [...svg.matchAll(/<path d="([^"]+)" fill="(#[0-9A-Fa-f]{6})"\/>/g)].map(
    ([, d, fill]) => ({ d, fill: fill.toUpperCase() }),
  );
  expect(paths).toHaveLength(22);
  expect(pertaminaLogo.paths).toEqual(paths);
});
