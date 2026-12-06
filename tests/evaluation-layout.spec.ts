import { selectPriceVendor } from "./helpers/price-vendor";
import { JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";
import { test, expect } from "./helpers/session";
import ExcelJS from "exceljs";
import { closeWorkStages, workStages } from "./helpers/work-stages";
import type { Page } from "@playwright/test";

const { lintang, selat, tanjung } = PIPELINE.vendors;
const { karang } = JETTY.vendors;

/** A Tahap Kerja in the column of Detail Pengadaan, opened from its drawer below 1024 px. */
const stage = async (page: Page, name: string) =>
  (await workStages(page)).getByRole("link", { name: new RegExp(`^${name} `) });

test("compact evaluation preserves confirmed inputs, results and workbook export", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const leaderSource = await reviewPath(context, PIPELINE.id, lintang.a5, lintang.id);
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=hea`);
  await expect(page.getByRole("navigation", { name: "Tahap pengadaan" })).toHaveCount(0);
  await expect(
    page.locator(
      ".stepper,.result-metadata,.preference-context,.evaluation-selection,.hea-preferences .badge,.evaluation-result-header .badge",
    ),
  ).toHaveCount(0);
  await expect(page.getByText("Hasil & jejak sumber", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Hasil tersimpan dengan input dan jejak sumber evaluasi.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Hasil evaluasi mendukung pemeriksaan; tidak menetapkan pemenang.", {
      exact: true,
    }),
  ).toHaveCount(0);
  const table = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
  await expect(table.locator("th button,.data-table-filter-trigger")).toHaveCount(0);
  await expect(
    page.getByText("Urutan berdasarkan nilai berpresisi penuh", { exact: true }),
  ).toHaveCount(0);
  await expect(table.getByRole("link", { name: lintang.a5, exact: true })).toHaveAttribute(
    "href",
    leaderSource,
  );
  const preferencesPanel = page.locator(".hea-preferences");
  const resultPanel = page.locator(".evaluation-result");
  if (page.viewportSize()!.width >= 1024) {
    expect((await preferencesPanel.boundingBox())!.x).toBeLessThan(
      (await resultPanel.boundingBox())!.x,
    );
    await expect(preferencesPanel).toHaveCSS("position", "sticky");
  } else {
    expect((await preferencesPanel.boundingBox())!.y).toBeLessThan(
      (await resultPanel.boundingBox())!.y,
    );
    await expect(preferencesPanel).toHaveCSS("position", "static");
  }
  const preference = page.getByLabel("Preferensi barang (%)");
  const original = await preference.inputValue();
  await preference.fill("");
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await preference.fill(original);
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-/);
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  await expect(table.locator("tbody tr")).toHaveCount(4);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    return document.fonts.ready;
  });
  await page.screenshot({ path: info.outputPath("hea-compact.png"), fullPage: true });
  if (page.viewportSize()!.width >= 1024) {
    await resultPanel.evaluate((element) => {
      (element as HTMLElement).style.minHeight = "1400px";
    });
    // Scroll past the top of the result panel, wherever the Vendor cards above it end.
    await resultPanel.evaluate((element) =>
      window.scrollTo(0, element.getBoundingClientRect().top + scrollY + 300),
    );
    await expect.poll(async () => Math.round((await preferencesPanel.boundingBox())!.y)).toBe(24);
    await resultPanel.evaluate((element) => {
      (element as HTMLElement).style.minHeight = "";
    });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.getByRole("button", { name: "Lihat Detail", exact: true }).click();
  const reportDialog = page.getByRole("dialog", { name: "Detail perhitungan HEA", exact: true });
  await expect(reportDialog.locator("embed.pdf-preview-frame")).toBeVisible();
  expect((await reportDialog.boundingBox())!.width).toBeGreaterThan(
    page.viewportSize()!.width * 0.9,
  );
  // Native PDF rendering finishes independently of the embed's DOM load.
  // This bounded pause is only for the observational screenshot, not acceptance.
  await page.waitForTimeout(800);
  // Keep the viewport fixed: a full-page capture resizes the native PDF surface.
  await page.screenshot({ path: info.outputPath("hea-report-dialog.png"), fullPage: false });
  await reportDialog.getByRole("button", { name: "Ekspor", exact: true }).click();
  const pdfDownload = page.waitForEvent("download");
  await reportDialog.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toMatch(/^Perhitungan-HEA-.+\.pdf$/);
  await pdf.saveAs(info.outputPath("hea-report.pdf"));
  await reportDialog.getByRole("button", { name: "Tutup detail HEA", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lihat Detail", exact: true })).toBeFocused();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  const download = await pending;
  const filename = info.outputPath("hea.xlsx");
  await download.saveAs(filename);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filename);
  const report = workbook.getWorksheet("Perhitungan HEA")!;
  expect(report).toBeTruthy();
  // Rank 1 heads both tables; with four Vendors the HEA table starts on row 14.
  expect(report.getCell("C6").value).toBe(lintang.name);
  expect(report.getCell("J6").value).toBe(0.3021);
  expect(report.getCell("I14").value).toBe(5756453829);
  const rows = JSON.stringify(workbook.getWorksheet("Rincian")!.getSheetValues());
  for (const vendor of Object.values(PIPELINE.vendors)) expect(rows).toContain(vendor.name);
  await (await stage(page, "Harga Timpang")).click();
  await selectPriceVendor(page, tanjung.name);
  await expect(
    page.getByRole("region", { name: "Overview Harga Timpang", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".stepper,.result-metadata,.evaluation-result-header .badge"),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("empty preferences show guidance, and one click saves, confirms and calculates", async ({
  page,
  context,
}) => {
  const source = await reviewPath(context, PIPELINE.id, tanjung.a5, tanjung.id);
  await page.goto(`/pengadaan/${JETTY.id}?tab=hea`);
  const evaluate = page.getByRole("button", { name: "Simpan", exact: true });
  await expect(page.getByRole("region", { name: "Evaluasi HEA belum tersedia" })).toBeVisible();
  await expect(evaluate).toHaveCount(0);
  await page.getByRole("link", { name: "Buka Dokumen", exact: true }).click();
  await page.getByRole("link", { name: `${karang.name} · Buka dokumen`, exact: true }).click();
  await page
    .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
    .getByRole("link", { name: "Buka Form A5", exact: true })
    .click();
  await expect(page.locator(".a5-review-header")).toBeVisible();
  // Leaving does not confirm a Form A5; "Konfirmasi" in the review panel does.
  const values = page.getByRole("button", { name: "Periksa nilai", exact: true });
  if (await values.count()) await values.click();
  await page.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await page.goBack();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await (await stage(page, "HEA")).click();
  await expect(page.getByRole("region", { name: "Leaderboard HEA belum tersedia" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Leaderboard HEA", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Simpan preferensi", exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Konfirmasi preferensi", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Preferensi barang (%)").fill("15");
  await expect(evaluate).toBeDisabled();
  await page.getByLabel("Preferensi jasa (%)").fill("7,5");
  await expect(evaluate).toBeEnabled();
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=hea`);
  await page.getByLabel("Preferensi barang (%)").fill("");
  await expect(page.getByRole("table", { name: "Leaderboard HEA", exact: true })).toHaveCount(0);
  await page.getByLabel("Preferensi barang (%)").fill("15.0");
  await page.getByLabel("Preferensi jasa (%)").fill("7,5");
  await evaluate.click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-/);
  await expect(
    page.getByRole("table", { name: "Leaderboard HEA", exact: true }).locator("tbody tr"),
  ).toHaveCount(4);
  await expect(page.getByLabel("Preferensi jasa (%)")).toHaveValue("7,5");
  await page.getByRole("link", { name: tanjung.a5, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${source}$`));
  await expect(page.locator("embed.review-pdf-preview")).toBeVisible();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-/);
  await expect(page.getByRole("table", { name: "Leaderboard HEA", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("automatic evaluation excludes a removed A5 and reports the remaining partial result", async ({
  page,
  context,
}) => {
  await page.goto(await reviewPath(context, PIPELINE.id, selat.a5, selat.id));
  await page.locator("header").getByRole("button", { name: "Hapus Form A5", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Hapus Form A5?", exact: true })
    .getByRole("button", { name: "Hapus Form A5", exact: true })
    .click();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await (await stage(page, "HEA")).click();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Leaderboard HEA", exact: true }).locator("tbody tr"),
  ).toHaveCount(3);
  await expect(page.locator(".evaluation-result .alert")).toContainText(selat.name);
});

test("old results-stage links recover to evaluation while preserving the snapshot parameter", async ({
  page,
}) => {
  // Saving gives a Hasil Evaluasi id without depending on how the seed numbers results.
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=hea`);
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-\d+$/);
  const result = new URL(page.url()).searchParams.get("hasil")!;
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=riwayat&hasil=${result}`);
  await expect(page).toHaveURL(new RegExp(`tab=hea&hasil=${result}$`));
  await expect(page.getByRole("heading", { name: "Leaderboard HEA", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lihat hasil & riwayat", exact: true }),
  ).toHaveCount(0);
});

test("price overview owns Excel export without an item detail panel", async ({ page }, info) => {
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=harga`);
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
  await selectPriceVendor(page, tanjung.name);
  const overview = page.getByRole("region", { name: "Overview Harga Timpang", exact: true });
  await expect(overview.getByRole("figure")).toHaveCount(3);
  await expect(overview.getByRole("figure", { name: "Komposisi Seluruh Item" })).toContainText(
    "3,8% · 12 item",
  );
  await expect(
    overview.getByRole("figure", { name: "Komposisi Barang", exact: true }),
  ).toContainText("2,8% · 4 item");
  await expect(overview.getByRole("figure", { name: "Komposisi Jasa", exact: true })).toContainText(
    "4,7% · 8 item",
  );
  await expect(
    page.locator(".evaluation-result,.result-filter-toolbar,.price-table-search"),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Detail Item", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lihat Detail", exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: info.outputPath("price-overview.png"), fullPage: true });
  const pending = page.waitForEvent("download");
  await overview.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  const filename = info.outputPath("harga.xlsx");
  await (await pending).saveAs(filename);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filename);
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Rekap File Harga Timpang"]);
  const report = workbook.worksheets[0];
  expect(report.getCell("B5").value).toBe(`Vendor: ${tanjung.name}`);
  // Row 29 is Item Pekerjaan 1.4.1, Material only and Timpang.
  expect(report.getCell("B29").value).toBe("1.4.1");
  expect(report.getCell("Z29").value).toBeCloseTo(79_400_000 / 59_608_000, 12);
  expect(report.getCell("AB29").value).toBe("Harga Timpang");
  expect(report.getCell("AC29").value).toBeNull();
  expect(report.getColumn("R").hidden).toBe(true);
  // Volume comes from the OE sheet, and Jumlah Harga is that volume times the unit price.
  expect(report.getCell("L29").value).toBe(40);
  expect(report.getCell("M29").value).toBe("set");
  expect(report.getCell("N29").value).toBe(1490200);
  expect(report.getCell("P29").value).toBe(59608000);
  // Row 112 is Item Pekerjaan 3.2.10, whose Material is exactly 110% of OE: Tidak Timpang.
  expect(report.getCell("B112").value).toBe("3.2.10");
  expect(report.getCell("Z112").value).toBe(1.1);
  expect(report.getCell("AB112").value).toBe("Harga Tidak Timpang");
  await page.goto(`/pengadaan/${JETTY.id}?tab=harga`);
  await selectPriceVendor(page, karang.name);
  await expect(page.getByRole("heading", { name: "OE belum dibuka" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
});

test("history keeps activity statistics without the removed evaluation browser", async ({
  page,
}) => {
  await page.goto("/riwayat");
  // Statistics and activity share one page; there are no tabs at all.
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Aktivitas per hari" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ekspor Excel" })).toHaveCount(0);
});

test("old links open the right Tahap Kerja at the top", async ({ page }) => {
  for (const [link, module] of [
    ["hea", "HEA"],
    [`harga&vendor=${tanjung.id}`, "Harga Timpang"],
  ]) {
    await page.goto(`/pengadaan/${PIPELINE.id}?tab=${link}`);
    await expect(await stage(page, module)).toHaveAttribute("aria-current", "step");
    await closeWorkStages(page);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=dokumen`);
  await expect(page.getByRole("tab", { name: "Link Google Drive" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeVisible();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=ringkasan`);
  await expect(page).toHaveURL(/tab=dokumen$/);
  await page.goto(`/pengadaan/${JETTY.id}?tab=hea`);
  await expect(page.locator(".hea-result-empty")).toContainText(karang.a5);
  await expect(page.getByLabel("Preferensi barang (%)")).toHaveCount(0);
});
