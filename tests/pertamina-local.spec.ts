import { selectPriceVendor } from "./helpers/price-vendor";
import { test, expect } from "./helpers/session";
import type { Page, TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import type { PertaminaCatalog } from "../src/infrastructure/pertamina/catalog";

const catalogPath = process.env.PRISM_PERTAMINA_REFERENCE;
const catalog = catalogPath
  ? (JSON.parse(readFileSync(catalogPath, "utf8")) as PertaminaCatalog & {
      sources: { relativePath: string }[];
    })
  : undefined;
test.skip(!catalog, "Requires an explicitly selected private local catalog.");
const sourcePath = (kind: string, index = 0) =>
  path.resolve(
    path.dirname(catalogPath!),
    "../..",
    catalog!.sources.filter((s) => s.kind === kind)[index].relativePath,
  );
const complete = "/pengadaan/proc-pertamina-complete";
const browserChecks = new WeakMap<Page, { errors: string[]; unexpected: string[] }>();

async function exportExcel(
  page: Page,
  info: TestInfo,
  filename: string,
  scope = page.locator("body"),
) {
  const download = page.waitForEvent("download");
  await scope.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  const target = info.outputPath(filename);
  await (await download).saveAs(target);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(target);
  return workbook;
}
async function openFields(page: Page) {
  await expect(page.locator(".a5-review-header")).toBeVisible();
  const button = page.getByRole("button", { name: "Periksa nilai", exact: true });
  if (await button.count()) await button.click();
  await expect(page.getByLabel("Harga Penawaran Barang", { exact: true })).toBeVisible();
}
async function openHistory(page: Page) {
  const allProcurements = page.getByRole("link", { name: "Semua pengadaan", exact: true });
  if (await allProcurements.isVisible()) await allProcurements.click();
  await expect(page.getByRole("heading", { level: 1, name: "Pengadaan" })).toBeVisible();
  const link = page.getByRole("link", { name: "Riwayat & Statistik", exact: true });
  if (!(await link.isVisible()))
    await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  await link.click();
}
async function checkLayout(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await expect(page.locator("body")).not.toContainText(/\b(dummy|simulasi|demo)\b/i);
}
test.beforeEach(async ({ page }) => {
  const errors: string[] = [],
    unexpected: string[] = [];
  browserChecks.set(page, { errors, unexpected });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.protocol.startsWith("http") &&
      (url.hostname !== "127.0.0.1" || url.pathname.startsWith("/api/"))
    )
      unexpected.push(request.url());
  });
});
test.afterEach(async ({ page }) => {
  expect(browserChecks.get(page)?.errors).toEqual([]);
  expect(browserChecks.get(page)?.unexpected).toEqual([]);
});

test("local HEA follows saved A5/preferences and reports the saved values", async ({
  page,
}, info) => {
  await page.goto(`${complete}?tab=hea`);
  const table = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(2);
  const vendor = catalog!.a5[0].candidate.vendorName;
  const oldRow = table.getByRole("row").filter({ hasText: vendor });
  const oldValue = await oldRow.locator("td.numeric").getAttribute("title");
  const initial = await exportExcel(page, info, "hea-initial.xlsx");
  expect(initial.getWorksheet("Perhitungan HEA")).toBeDefined();
  await oldRow.getByRole("link").click();
  await openFields(page);
  // With a Komponen Biaya table, HPB and HPJ are the sums of its lines, corrected through them.
  const values = catalog!.a5[0].candidate.values;
  const lines = values.komponen_biaya;
  const sum = (group: { domestic: string; foreign: string }[]) =>
    group.reduce((total, line) => total + BigInt(line.domestic) + BigInt(line.foreign), 0n);
  if (lines) {
    // Komponen Biaya starts closed.
    await page.getByRole("button", { name: /^Komponen Biaya/ }).click();
    await page
      .getByLabel(`Biaya Dalam Negeri ${lines.goods[0].name}`, { exact: true })
      .fill((BigInt(lines.goods[0].domestic) + 1000000n).toString());
  } else
    await page
      .getByLabel("Harga Penawaran Barang", { exact: true })
      .fill((BigInt(values.hpb) * 2n).toString());
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /Konfirmasi/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(
    table.getByRole("row").filter({ hasText: vendor }).locator("td.numeric"),
  ).not.toHaveAttribute("title", oldValue!);
  await page.getByLabel("Preferensi barang (%)").fill("0");
  await page.getByLabel("Preferensi jasa (%)").fill("0");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  const hpb = lines ? sum(lines.goods) + 1000000n : BigInt(values.hpb) * 2n;
  const hpj = lines ? sum(lines.services) : BigInt(values.hpj);
  const expected = (hpb + hpj + BigInt(values.knb)).toString();
  await expect(
    table.getByRole("row").filter({ hasText: vendor }).locator("td.numeric"),
  ).toHaveAttribute("title", expected);
  const latest = await exportExcel(page, info, "hea-edited.xlsx");
  expect(JSON.stringify(latest.getWorksheet("Rincian")!.getSheetValues())).toContain(expected);
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("hea-local.png"), fullPage: true });
  await page.getByRole("button", { name: "Lihat Detail", exact: true }).click();
  await expect(page.locator("embed.hea-report-pdf")).toBeVisible();
  const pdf = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Ekspor", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  await (await pdf).saveAs(info.outputPath("hea-local.pdf"));
  await page.getByRole("button", { name: "Tutup detail HEA", exact: true }).click();
  await openHistory(page);
  await expect(page.getByRole("tab", { name: "Hasil Evaluasi", exact: true })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Aktivitas", exact: true })).toBeVisible();
});

test("raw uploads save without confirmation and make HEA/price available", async ({
  page,
}, info) => {
  const base = "/pengadaan/proc-pertamina-new";
  await page.goto(`${base}?tab=dokumen`);
  await page.getByRole("button", { name: "Tambah vendor", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Tambah vendor", exact: true })
    .getByLabel("Pilih Form A5 vendor")
    .setInputFiles([sourcePath("FORM_A5", 0), sourcePath("FORM_A5", 1)]);
  await openFields(page);
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByText("Vendor dan data telah disimpan.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: /Konfirmasi/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Selesai", exact: true }).click();
  await page.getByLabel("Preferensi barang (%)").fill("25");
  await page.getByLabel("Preferensi jasa (%)").fill("7,5");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Leaderboard HEA" }).locator("tbody tr"),
  ).toHaveCount(2);
  await page.getByLabel("Pilih berkas dokumen", { exact: true }).setInputFiles(sourcePath("OE"));
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan Data", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  const card = page.locator(".procurement-vendor-card").filter({
    has: page.getByRole("heading", { name: catalog!.a5[0].candidate.vendorName, exact: true }),
  });
  await card.getByRole("link", { name: /Buka dokumen/ }).click();
  await page
    .getByLabel("Unggah Rincian Penawaran", { exact: true })
    .setInputFiles(sourcePath("OFFER"));
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan Data", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  const vendorDialog = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
  await expect(vendorDialog).toBeVisible();
  await vendorDialog.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Tahap Kerja" })
    .getByRole("link", { name: /^Harga Timpang / })
    .click();
  await selectPriceVendor(page, catalog!.a5[0].candidate.vendorName);
  await expect(
    page.getByRole("region", { name: "Overview Harga Timpang", exact: true }).getByRole("figure"),
  ).toHaveCount(3);
  const workbook = await exportExcel(page, info, "harga-upload.xlsx");
  expect(workbook.worksheets.map((s) => s.name)).toEqual(["Rekap File Harga Timpang"]);
  expect(workbook.worksheets[0].getColumn("R").hidden).toBe(true);
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("price-upload.png"), fullPage: true });
});

test("spreadsheet edits leave evaluation unchanged", async ({ page }, info) => {
  await page.goto(`${complete}?tab=harga`);
  await selectPriceVendor(page, catalog!.a5[0].candidate.vendorName);
  const original = await exportExcel(page, info, "price-before.xlsx");
  await page
    .getByRole("navigation", { name: "Tahap Kerja" })
    .getByRole("link", { name: /^Dokumen / })
    .click();
  await page
    .locator(".owner-estimate-document")
    .getByRole("link", { name: "Lihat", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit OE", exact: true }).click();
  const box = page
    .locator('.work-tree-row[data-kind="ITEM"] [data-field="material"] input')
    .first();
  await box.fill("123,45");
  await box.press("Tab");
  await page.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(page.getByText("Mode Edit", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Tahap Kerja" })
    .getByRole("link", { name: /^Harga Timpang / })
    .click();
  await selectPriceVendor(page, catalog!.a5[0].candidate.vendorName);
  const after = await exportExcel(page, info, "price-after.xlsx");
  expect(after.worksheets[0].getSheetValues()).toEqual(original.worksheets[0].getSheetValues());
  await openHistory(page);
  await expect(page.getByRole("tab", { name: "Hasil Evaluasi", exact: true })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Aktivitas", exact: true })).toBeVisible();
});

test("price vendor selection prevents another supplier inheriting the prepared result", async ({
  page,
}, info) => {
  await page.goto(`${complete}?tab=harga`);
  const selector = page.getByRole("combobox", { name: "Vendor Harga Timpang", exact: true });
  await expect(selector).toHaveText("Pilih vendor");
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
  await selectPriceVendor(page, catalog!.a5[0].candidate.vendorName);
  const ownerId = new URL(page.url()).searchParams.get("vendor")!;
  await expect(page.getByRole("figure")).toHaveCount(3);
  await expect(
    page.getByText(`Penawaran: ${catalog!.sources.find((s) => s.kind === "OFFER")!.name}`, {
      exact: true,
    }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toContain(
    catalog!.a5[0].candidate.vendorName.replace(/[^\w-]/g, "-"),
  );
  const file = info.outputPath("price-owned.xlsx");
  await download.saveAs(file);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  expect(workbook.worksheets[0].getCell("B5").value).toBe(
    `Vendor: ${catalog!.a5[0].candidate.vendorName}`,
  );
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("price-vendor-result.png"), fullPage: true });
  await selectPriceVendor(page, catalog!.a5[1].candidate.vendorName);
  await expect(
    page.getByRole("heading", {
      name: "Belum ada Rincian Penawaran untuk vendor ini",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka dokumen vendor", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("price-vendor-empty.png"), fullPage: true });
  await page.goBack();
  await expect(selector).toContainText(catalog!.a5[0].candidate.vendorName);
  await expect(page.getByRole("figure")).toHaveCount(3);
  await page.goBack();
  await expect(selector).toHaveText("Pilih vendor");
  await expect(page.getByRole("figure")).toHaveCount(0);
  await page.goto(`${complete}?tab=harga&vendor=outside&hasil=unknown`);
  await expect(selector).toHaveText("Pilih vendor");
  await expect(page.getByRole("figure")).toHaveCount(0);
  await page.goto(`${complete}?tab=harga&vendor=${encodeURIComponent(ownerId)}&hasil=outside`);
  await expect(page.getByRole("figure")).toHaveCount(3);
  await expect(page).not.toHaveURL(/hasil=/);
});

// What-if reads the latest Hasil Evaluasi HEA, which reads the reviewed Komponen Biaya table.
const whatIfSizes = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];
const fitsWidth = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
const grouped = (whole: bigint) => whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
async function openWhatIfList(page: Page) {
  await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pengadaan" })).toBeVisible();
  const link = page.getByRole("link", { name: "What-if", exact: true });
  if (!(await link.isVisible()))
    await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  await link.click();
  await expect(page).toHaveURL(/\/what-if$/);
}

for (const viewport of whatIfSizes)
  test.describe(`What-if ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    test("reviewed Komponen Biaya flows through HEA into a saved What-if scenario", async ({
      page,
    }, info) => {
      test.skip(info.project.name === "pertamina-phone", "What-if has no phone layout.");
      await page.goto(`${complete}?tab=hea`);
      const board = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
      const rows = board.locator("tbody tr");
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0).getByRole("cell").first()).toHaveText("1");
      const leader = (await rows.nth(0).locator("strong").innerText()).trim();
      const runnerUp = (await rows.nth(1).locator("strong").innerText()).trim();
      const hea = (vendor: string) =>
        board.getByRole("row").filter({ hasText: vendor }).locator("td.numeric");
      const heaBefore = (await hea(runnerUp).getAttribute("title"))!;
      const table = (vendor: string) =>
        catalog!.a5.find((a5) => a5.candidate.vendorName === vendor)?.candidate.values
          .komponen_biaya;
      expect(table(leader), "Komponen Biaya missing from the local catalog").toBeDefined();
      expect(table(runnerUp), "Komponen Biaya missing from the local catalog").toBeDefined();

      // Review: correct one Komponen Biaya line of the runner-up, so its HEA goes up.
      const line = table(runnerUp)!.goods[0];
      const corrected = BigInt(line.domestic) + 1_000_000n;
      await board.getByRole("row").filter({ hasText: runnerUp }).getByRole("link").click();
      await openFields(page);
      await page.getByRole("button", { name: /^Komponen Biaya/ }).click();
      const review = page.getByRole("table", { name: "Komponen Biaya", exact: true });
      await expect(review).toBeVisible();
      await review
        .getByLabel(`Biaya Dalam Negeri ${line.name}`, { exact: true })
        .fill(corrected.toString());
      await page.getByRole("button", { name: "Simpan", exact: true }).click();
      await expect(page.getByRole("dialog", { name: /Konfirmasi/ })).toHaveCount(0);
      await fitsWidth(page);
      await page.screenshot({ path: info.outputPath("what-if-review.png") });
      await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();

      // HEA: the leaderboard follows the corrected table; the ranking stays.
      await expect(hea(runnerUp)).not.toHaveAttribute("title", heaBefore);
      const heaAfter = (await hea(runnerUp).getAttribute("title"))!;
      expect(Number(heaAfter)).toBeGreaterThan(Number(heaBefore));
      await expect(rows.nth(0)).toContainText(leader);

      // What-if from the Pengadaan page starts from that Hasil Evaluasi HEA.
      await page.getByRole("link", { name: "What-if", exact: true }).click();
      await expect(page).toHaveURL(/\/what-if\/proc-pertamina-complete\?dari=pengadaan$/);
      const pickVendor = async (vendor: string) => {
        await page.getByRole("button", { name: "Pilih Vendor", exact: true }).click();
        await page.getByRole("option", { name: vendor, exact: true }).click();
        await expect(page.getByRole("table", { name: `Form A5 ${vendor}` })).toBeVisible();
      };
      const lineCells = (vendor: string, name: string) =>
        page
          .getByRole("table", { name: `Form A5 ${vendor}` })
          .getByRole("row")
          .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
          .first()
          .locator("td.what-if-cell");
      await pickVendor(runnerUp);
      await expect(lineCells(runnerUp, line.name).first()).toHaveText(grouped(corrected));

      // Change one cell: the leader's first Barang line grows past the runner-up's HEA.
      const summary = page.getByRole("region", { name: "Ringkasan Vendor terpilih" });
      const ranking = page.getByRole("region", { name: "Peringkat Vendor" });
      const [startOrder, simulatedOrder] = [0, 1].map((n) =>
        ranking.getByRole("list").nth(n).getByRole("listitem"),
      );
      await pickVendor(leader);
      await expect(summary).toContainText("Tidak ada");
      await expect(simulatedOrder.first()).toContainText(leader);
      const pushed = 2n * BigInt(heaAfter.split(".")[0]) + 1_000_000n;
      await lineCells(leader, table(leader)!.goods[0].name).first().getByRole("button").click();
      await page.getByRole("textbox", { name: /^Nilai baru/ }).fill(pushed.toString());
      await expect(simulatedOrder.first()).toContainText(runnerUp);
      await expect(startOrder.first()).toContainText(leader);
      await expect(ranking.getByLabel("turun", { exact: true })).toHaveCount(1);
      await expect(ranking.getByLabel("naik", { exact: true })).toHaveCount(1);
      await expect(summary).not.toContainText("Tidak ada");
      await fitsWidth(page);
      await page.screenshot({ path: info.outputPath("what-if-simulation.png") });

      // Save it: the scenario becomes a read-only tab on this page.
      const name = "Alur review HEA";
      const note = "Uji alur browser";
      await page.getByRole("button", { name: "Simpan skenario", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Simpan skenario" });
      await dialog.getByLabel("Nama").fill(name);
      await dialog.getByLabel("Catatan (opsional)").fill(note);
      await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        page.getByRole("status").filter({ hasText: "Skenario tersimpan" }),
      ).toBeVisible();
      const tab = page.getByRole("tab", { name });
      await expect(tab).toBeVisible();
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("button", { name: "Lanjutkan dari sini" })).toBeVisible();
      await expect(simulatedOrder.first()).toContainText(runnerUp);
      await fitsWidth(page);
      await page.screenshot({ path: info.outputPath("what-if-scenario-tab.png") });

      // Saved, so Kembali returns to the Pengadaan page without asking.
      await page.getByRole("button", { name: "Kembali", exact: true }).click();
      await expect(page).toHaveURL(/\/pengadaan\/proc-pertamina-complete\?tab=hea$/);
      await expect(board).toBeVisible();

      // The What-if list finds it by name, grouped under its Pengadaan.
      await openWhatIfList(page);
      const list = page.getByRole("region", { name: "Daftar What-if" });
      // The table view lists each Skenario Tersimpan under its Pengadaan.
      await list.getByRole("button", { name: "Tabel", exact: true }).click();
      await list.getByLabel("Cari Pengadaan atau Skenario Tersimpan").fill(name);
      await expect(list.locator(".what-if-count")).toHaveText("1 pengadaan · 1 Skenario Tersimpan");
      const listed = list.locator("tbody tr");
      await expect(listed).toHaveCount(2);
      await expect(listed.nth(0)).toContainText("PGD-003");
      await expect(listed.nth(1)).toHaveClass(/what-if-scenario-row/);
      await expect(listed.nth(1)).toContainText(name);
      await expect(listed.nth(1)).toContainText(note);
      await expect(listed.nth(1)).toContainText(`Peringkat 1: ${runnerUp}`);
      await expect(listed.nth(1)).not.toContainText("Dibuat dari Hasil Evaluasi lama");
      await fitsWidth(page);
      await page.screenshot({ path: info.outputPath("what-if-list.png") });
      await listed
        .nth(1)
        .getByRole("link", { name: `Buka ${name}` })
        .click();
      await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    });
  });
