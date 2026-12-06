// @vitest-environment node
import { expect, it } from "vitest";
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { readFile, writeFile } from "node:fs/promises";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../testing/application";
import { buildWhatIfReport, whatIfReportFilename } from "../application/what-if-report";
import type { WhatIfWorkspace } from "../application/what-if";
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
  const [ranking] = report.tables;
  expect(ranking.heading).toBe("HEA dan Peringkat Vendor");
  expect(ranking.columns.map((column) => column.label)).toEqual([
    "Peringkat Simulasi",
    "Vendor",
    "HEA Titik Awal",
    "HEA Simulasi",
    "Selisih HEA",
    "Peringkat Titik Awal",
  ]);
  // In simulated rank order; the Vendors nobody changed keep their HEA.
  expect(ranking.rows.map((row) => [row[0], row[1], row[2], row[4], row[5]])).toEqual([
    ["1", "PT Tanjung Arus Pipindo", "Rp5.784.728.897", expect.stringMatching(/^−Rp/), "2"],
    ["2", "CV Lintang Pesisir Mekanikal", "Rp5.756.453.829", "Rp0", "1"],
    ["3", "PT Bumi Kenanga Rekayasa", "Rp6.145.076.416", "Rp0", "3"],
    ["4", "PT Selat Baruna Konstruksi", "Rp6.245.764.621", "Rp0", "4"],
  ]);
  expect(report.footer).toBe(
    "Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak 6 Des 2026, 17.40 WITA oleh Bayu Pratama",
  );
});

it("writes the simulation as an A4 portrait PDF", async () => {
  const { commands, procurement, moved } = simulation();
  const bytes = await commands.previewWhatIf({
    workspace: moved,
    procurement,
    printedBy: bayu,
    ...printed,
  });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getTitle()).toBe("Hasil Simulasi What-if");
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if.pdf`, bytes);
});

it("puts the footer and the page number on every page of a long PDF, repeating the table head", async () => {
  const { procurement, moved } = simulation();
  const many: WhatIfWorkspace = {
    ...moved,
    results: Array.from({ length: 60 }, (_, index) => ({
      ...moved.results[index % moved.results.length],
      rank: index + 1,
    })),
  };
  const report = buildWhatIfReport({ workspace: many, procurement, printedBy: bayu, ...printed });
  const bytes = await renderWhatIfPdf(report);
  if (process.env.PRISM_REPORT_QA_DIR)
    await writeFile(`${process.env.PRISM_REPORT_QA_DIR}/what-if-long.pdf`, bytes);
  const pages = await pageTexts(bytes);
  expect(pages.length).toBeGreaterThan(1);
  pages.forEach((lines, index) => {
    expect(lines).toContain(
      "Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak 6 Des 2026, 17.40 WITA oleh Bayu Pratama",
    );
    expect(lines).toContain(`Halaman ${index + 1} dari ${pages.length}`);
    expect(lines).toContain("HEA Titik Awal");
  });
  // Every row is written once: none is cut between pages.
  const ranks = pages.flat().filter((line) => /^\d+$/.test(line));
  for (let rank = 1; rank <= 60; rank++) expect(ranks).toContain(String(rank));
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
