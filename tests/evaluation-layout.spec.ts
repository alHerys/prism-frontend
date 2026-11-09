import { selectPriceVendor } from "./helpers/price-vendor";
import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";

test("compact evaluation preserves confirmed inputs, results and workbook export", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/pengadaan/proc-showcase?tab=hea");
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
  await expect(table.getByRole("link", { name: "Form-A5-Nusa.pdf", exact: true })).toHaveAttribute(
    "href",
    "/pengadaan/proc-showcase/review/doc-25",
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
  await expect(table.locator("tbody tr")).toHaveCount(2);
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
    await page.evaluate(() => window.scrollTo(0, 650));
    await expect.poll(async () => Math.round((await preferencesPanel.boundingBox())!.y)).toBe(24);
    await resultPanel.evaluate((element) => {
      (element as HTMLElement).style.minHeight = "";
    });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.getByRole("button", { name: "Lihat Detail", exact: true }).click();
  const reportDialog = page.getByRole("dialog", { name: "Detail perhitungan HEA", exact: true });
  await expect(reportDialog.locator("embed.hea-report-pdf")).toBeVisible();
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
  expect(report.getCell("C6").value).toBe("PT Nusa Teknik Mandiri");
  expect(report.getCell("J6").value).toBe(0.3769);
  expect(report.getCell("I12").value).toBe(1261794759);
  const rows = JSON.stringify(workbook.getWorksheet("Rincian")!.getSheetValues());
  expect(rows).toContain("PT Nusa Teknik Mandiri");
  expect(rows).toContain("PT Borneo Teknik Nusantara");
  await page.getByRole("button", { name: "Harga Timpang", exact: true }).click();
  await selectPriceVendor(page, "PT Nusa Teknik Mandiri");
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
}) => {
  await page.goto("/pengadaan/proc-terminal?tab=hea");
  const evaluate = page.getByRole("button", { name: "Simpan", exact: true });
  await expect(page.getByRole("region", { name: "Evaluasi HEA belum tersedia" })).toBeVisible();
  await expect(evaluate).toHaveCount(0);
  await page.getByRole("link", { name: /PT Nusa Teknik Mandiri.*Buka dokumen/ }).click();
  await page
    .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
    .getByRole("link", { name: "Buka Form A5", exact: true })
    .click();
  await expect(page.locator(".a5-review-header")).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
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
  await page.goto("/pengadaan/proc-showcase?tab=hea");
  await page.getByLabel("Preferensi barang (%)").fill("");
  await expect(page.getByRole("table", { name: "Leaderboard HEA", exact: true })).toHaveCount(0);
  await page.getByLabel("Preferensi barang (%)").fill("15.0");
  await page.getByLabel("Preferensi jasa (%)").fill("7,5");
  await evaluate.click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-/);
  await expect(
    page.getByRole("table", { name: "Leaderboard HEA", exact: true }).locator("tbody tr"),
  ).toHaveCount(2);
  await expect(page.getByLabel("Preferensi jasa (%)")).toHaveValue("7.5");
  await page.getByRole("link", { name: "Form-A5-Nusa.pdf", exact: true }).click();
  await expect(page).toHaveURL(/review\/doc-25/);
  await expect(page.locator("embed.review-pdf-preview")).toBeVisible();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(page).toHaveURL(/tab=hea&hasil=result-/);
  await expect(page.getByRole("table", { name: "Leaderboard HEA", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("automatic evaluation excludes a removed A5 and reports the remaining partial result", async ({
  page,
}) => {
  await page.goto("/pengadaan/proc-showcase/review/doc-26");
  await page.locator("header").getByRole("button", { name: "Hapus Form A5", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Hapus Form A5?", exact: true })
    .getByRole("button", { name: "Hapus Form A5", exact: true })
    .click();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Leaderboard HEA", exact: true }).locator("tbody tr"),
  ).toHaveCount(1);
  await expect(page.locator(".evaluation-result .alert")).toContainText(
    "PT Borneo Teknik Nusantara",
  );
});

test("old results-stage links recover to evaluation while preserving the snapshot parameter", async ({
  page,
}) => {
  await page.goto("/pengadaan/proc-showcase?tab=riwayat&hasil=result-33");
  await expect(page).toHaveURL(/tab=hea&hasil=result-33/);
  await expect(page.getByRole("heading", { name: "Leaderboard HEA", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lihat hasil & riwayat", exact: true }),
  ).toHaveCount(0);
});

test("price overview owns Excel export without an item detail panel", async ({ page }, info) => {
  await page.goto("/pengadaan/proc-showcase?tab=harga");
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
  await selectPriceVendor(page, "PT Nusa Teknik Mandiri");
  const overview = page.getByRole("region", { name: "Overview Harga Timpang", exact: true });
  await expect(overview.getByRole("figure")).toHaveCount(3);
  await expect(overview.getByRole("figure", { name: "Komposisi Seluruh Item" })).toContainText(
    "50% · 1 item",
  );
  await expect(
    overview.getByRole("figure", { name: "Komposisi Barang", exact: true }),
  ).toContainText("100% · 1 item");
  await expect(overview.getByRole("figure", { name: "Komposisi Jasa", exact: true })).toContainText(
    "100% · 1 item",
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
  expect(report.getCell("B5").value).toBe("Vendor: PT Nusa Teknik Mandiri");
  expect(report.getCell("Z10").value).toBe(1.25);
  expect(report.getCell("AB10").value).toBe("Harga Timpang");
  expect(report.getColumn("R").hidden).toBe(true);
  // Volume comes from the OE sheet, and Jumlah Harga is that volume times the unit price.
  expect(report.getCell("L10").value).toBe(120);
  expect(report.getCell("M10").value).toBe("m");
  expect(report.getCell("N10").value).toBe(100000);
  expect(report.getCell("P10").value).toBe(12000000);
  await page.goto("/pengadaan/proc-terminal?tab=harga");
  await selectPriceVendor(page, "PT Nusa Teknik Mandiri");
  await expect(page.getByRole("heading", { name: "OE belum dibuka" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ekspor Excel", exact: true })).toHaveCount(0);
});

test("history keeps activity statistics without the removed evaluation browser", async ({
  page,
}) => {
  await page.goto("/riwayat");
  await expect(page.getByRole("tab", { name: "Hasil Evaluasi", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Statistik Aktivitas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Aktivitas per hari" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ekspor Excel" })).toHaveCount(0);
});

test("old links land on the right part of the single page", async ({ page }) => {
  // A short page stops at its end; a long one brings the section to the top.
  const arrived = () =>
    page.locator("#evaluasi").evaluate((section) => {
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      return scrollY > 0 && (section.getBoundingClientRect().top < 40 || atEnd);
    });
  for (const [link, module] of [
    ["hea", "HEA"],
    ["harga&vendor=showcase-nusa", "Harga Timpang"],
  ]) {
    await page.goto(`/pengadaan/proc-showcase?tab=${link}`);
    await expect(page.getByRole("button", { name: module, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(arrived).toBe(true);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
  await page.goto("/pengadaan/proc-showcase?tab=ringkasan");
  await expect(page.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeVisible();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goto("/pengadaan/proc-showcase?tab=dokumen");
  await expect(page).toHaveURL(/tab=ringkasan/);
  await page.goto("/pengadaan/proc-terminal?tab=hea");
  await expect(page.locator(".hea-result-empty")).toContainText("Form_A5_Nusa.pdf");
  await expect(page.getByLabel("Preferensi barang (%)")).toHaveCount(0);
});
