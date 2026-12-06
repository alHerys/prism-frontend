import { selectPriceVendor } from "./helpers/price-vendor";
import { procurementList, procurementRows } from "./helpers/procurement-list";
import { test, expect } from "./helpers/session";
import type { Page, TestInfo } from "@playwright/test";
import ExcelJS from "exceljs";
import path from "node:path";
import { JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";
import { fillProcurementKind, pickFungsi } from "./helpers/fungsi";

// Observe actual requests: Playwright's fixed clock replaces the Performance API.
const excelLoaded = new WeakSet<Page>();

// Every test uses a fresh browser context and the application's synthetic initial
// state. Fixed Date leaves the real processing timers running.
test.beforeEach(async ({ page, baseURL }) => {
  page.on("request", (request) => {
    if (/exceljs.*\.js/.test(request.url())) excelLoaded.add(page);
  });
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(baseURL!) || /^(blob:|data:|chrome:|chrome-extension:)/.test(url))
      await route.continue();
    else await route.abort("blockedbyclient");
  });
});

async function click(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
}
async function tab(page: Page, name: string) {
  if (name === "Dokumen" || name === "HEA" || name === "Harga Timpang") {
    await page
      .getByRole("navigation", { name: "Tahap Kerja" })
      .getByRole("link", { name: new RegExp(`^${name} `) })
      .click();
  } else await page.getByRole("tab", { name, exact: true }).click();
}
async function capture(page: Page, name: string) {
  await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
  if (name === "review") await expect(page.getByLabel("TKDN jasa (%)")).toBeVisible();
  if (name === "dashboard") {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const region of ["Terakhir diperbarui", "Aktivitas", "Dokumen"])
      await expect(page.getByRole("region", { name: region, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toHaveCount(0);
  }
  const close = page.getByRole("button", { name: "Tutup pemberitahuan" });
  if (await close.count()) await close.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  // Native PDF plugin contents vary; mask them in visual comparisons.
  await page.evaluate(() => document.fonts.ready);
  // Let the page entrance finish so the scrollbar and widths are settled before capturing.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );
  // Functional acceptance and reconstructed visual regression are separate runs.
  // Keep the original snapshots intact; the visual config selects its own namespace.
  if (process.env.PRISM_VISUAL_CAPTURE === "1") {
    await expect(page).toHaveScreenshot(`prism-${name}.png`, {
      fullPage: true,
      mask: name === "review" ? [page.locator("embed.review-pdf-preview")] : [],
    });
  }
}
const { lumut } = JETTY.vendors;
/** Fills the Kalkulator OE and presses Hitung estimasi. */
async function estimate(page: Page, uraian: string, unit: string, quantity: string) {
  await page.getByLabel("Uraian pekerjaan").fill(uraian);
  await page.getByRole("combobox", { name: "Satuan", exact: true }).click();
  await page.getByRole("option", { name: unit, exact: true }).click();
  await page.getByLabel("Kuantitas", { exact: true }).fill(quantity);
  await click(page, "Hitung estimasi");
}
async function openProcurement(page: Page, name: string, captureList?: string) {
  await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  // A row selects its Pengadaan for the preview; the preview opens it.
  await procurementList(page).getByRole("button", { name, exact: true }).click();
  const preview = page.getByRole("region", { name: "Pratinjau pengadaan", exact: true });
  await expect(preview.getByRole("heading", { name, exact: true })).toBeVisible();
  if (captureList) await capture(page, captureList);
  await preview.getByRole("link", { name: "Buka Pengadaan", exact: true }).click();
}
async function openA5Review(page: Page) {
  await page.getByRole("link", { name: `${lumut.name} · Buka dokumen`, exact: true }).click();
  await page
    .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
    .getByRole("link", { name: "Buka Form A5", exact: true })
    .click();
}
async function returnToEvaluation(page: Page, module = "HEA") {
  await expect(page).not.toHaveURL(/\/review\//);
  const picker = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
  if (await picker.count())
    await picker.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await expect(page.locator(".vendor-focus-shell, .work-header")).toBeVisible();
  if (await page.locator(".vendor-focus-shell").count()) await page.locator(".review-back").click();
  await tab(page, module);
}
/** HEA of CV Lintang Pesisir Mekanikal at Preferensi 15% / 7,5%, from scripts/hea-oracle.py. */
const LINTANG_HEA = "5714614463.3038489122639254123834568491513267989481";
async function exportWorkbook(page: Page, info: TestInfo, name: string) {
  const pending = page.waitForEvent("download");
  await click(page, "Ekspor Excel");
  const download = await pending;
  expect(excelLoaded.has(page)).toBe(true);
  expect(download.suggestedFilename()).toMatch(/^PRISM-.*\.xlsx$/);
  const filename = info.outputPath(`${name}.xlsx`);
  await download.saveAs(filename);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filename);
  const sheets =
    name === "price"
      ? ["Rekap File Harga Timpang"]
      : [
          ...(name === "hea" ? ["Perhitungan HEA"] : []),
          "Keterangan",
          "Ringkasan",
          "Rincian",
          "Jejak Sumber",
        ];
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(sheets);
  return workbook;
}

test("desktop shell, sidebar, keyboard dialog and unsaved correction protection", async ({
  page,
}) => {
  await page.goto("/");
  await capture(page, "dashboard");
  await click(page, "Ringkas navigasi");
  await expect(page.getByRole("button", { name: "Perluas navigasi" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(
    page
      .getByRole("navigation", { name: "Navigasi utama" })
      .getByRole("link", { name: "Bank Data OE" }),
  ).toBeVisible();
  await capture(page, "dashboard-collapsed");
  await click(page, "Perluas navigasi");
  await openProcurement(page, JETTY.name, "procurement-list");
  await capture(page, "procurement-detail");
  await openA5Review(page);
  await expect(page.getByRole("navigation", { name: "Navigasi utama" })).toHaveCount(0);
  await capture(page, "review");
  const confirmationRect = await page
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .boundingBox();
  expect(confirmationRect).not.toBeNull();
  expect(confirmationRect!.y + confirmationRect!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height,
  );
  // An unconfirmed Form A5 asks to keep it as a draft or discard it on leaving.
  await click(page, "Kembali ke pengadaan");
  const unconfirmed = page.getByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  await expect(unconfirmed).toBeVisible();
  await unconfirmed.getByRole("button", { name: "Kembali memeriksa", exact: true }).click();
  await expect(unconfirmed).toHaveCount(0);
  // Once confirmed, an unsaved correction asks to save or discard it.
  await click(page, "Konfirmasi");
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await page.getByLabel("TKDN jasa (%)").fill("31.6");
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  await click(page, "Kembali ke pengadaan");
  const dialog = page.getByRole("dialog", { name: "Perubahan belum disimpan" });
  await expect(dialog).toBeVisible();
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("31.6");
  await click(page, "Kembali ke pengadaan");
  await dialog.getByRole("button", { name: "Buang perubahan" }).click();
  await returnToEvaluation(page, "Dokumen");
  await openA5Review(page);
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("21,6");
  await page.getByLabel("TKDN jasa (%)").fill("31.6");
  await click(page, "Kembali ke pengadaan");
  await dialog.getByRole("button", { name: "Simpan" }).click();
  await returnToEvaluation(page, "Dokumen");
  await openA5Review(page);
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("31,6");
  await expect(page.getByText("Dikoreksi", { exact: true })).toBeVisible();
  await page.getByLabel("TKDN jasa (%)").fill("32");
  await page.goBack();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("32");
  await page.goBack();
  await dialog.getByRole("button", { name: "Buang perubahan" }).click();
  await returnToEvaluation(page, "Dokumen");
  await openA5Review(page);
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("31,6");
});

test("confirmed HEA, read-only price results and Bank Data preserve XLSX traceability", async ({
  page,
}, info) => {
  const errors: string[] = [];
  const outbound: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).origin !== new URL(info.project.use.baseURL as string).origin
    )
      outbound.push(request.url());
  });
  await page.goto(`/pengadaan/${JETTY.id}?tab=hea`);
  expect(excelLoaded.has(page)).toBe(false);
  await expect(page.locator(".hea-result-empty")).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toHaveCount(0);
  // The pipeline Pengadaan holds confirmed synthetic Form A5 and Preferensi 11% / 7%. The
  // current evaluation page no longer exposes document review selectors.
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=hea`);
  await page.getByLabel("Preferensi barang (%)").fill("15");
  await page.getByLabel("Preferensi jasa (%)").fill("7.5");
  for (const checkbox of await page.getByRole("checkbox").all()) await checkbox.check();
  await click(page, "Simpan");
  await expect(page.getByRole("heading", { name: "Leaderboard HEA" })).toBeVisible();
  // scripts/hea-oracle.py (Python Decimal, precision 50) at Preferensi 15% / 7,5%.
  await expect(page.locator(`td[title="${LINTANG_HEA}"]`)).toBeVisible();
  // The completion notice arrives after the table; close it so the capture never races it.
  const notice = page.getByRole("status").filter({ hasText: "Evaluasi HEA selesai" });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Tutup pemberitahuan" }).click();
  await expect(notice).toHaveCount(0);
  await capture(page, "hea-result");
  await click(page, "Lihat Detail");
  await expect(
    page.getByRole("dialog", { name: "Detail perhitungan HEA" }).locator("embed.pdf-preview-frame"),
  ).toBeVisible();
  await click(page, "Tutup detail HEA");
  const hea = await exportWorkbook(page, info, "hea");
  expect(hea.getWorksheet("Perhitungan HEA")!.getCell("J6").value).toBe(0.3021);
  expect(JSON.stringify(hea.getWorksheet("Rincian")!.getSheetValues())).toContain(LINTANG_HEA);
  expect(JSON.stringify(hea.getWorksheet("Jejak Sumber")!.getSheetValues())).toContain("7,5%");
  await tab(page, "Harga Timpang");
  await selectPriceVendor(page, PIPELINE.vendors.tanjung.name);
  await expect(page.locator(".evaluation-price-sources")).toHaveCount(0);
  const price = await exportWorkbook(page, info, "price");
  // Tanjung Arus offers the gate valve Material at exactly 110% of OE.
  const sheet = price.getWorksheet("Rekap File Harga Timpang")!;
  const valve = sheet.getColumn("B").values.indexOf("3.2.10");
  expect(sheet.getCell(`C${valve}`).value).toBe("Gate valve ANSI 150 flanged dia. 8 inci");
  expect(sheet.getCell(`Z${valve}`).value).toBe(1.1);
  expect(sheet.getCell(`AB${valve}`).value).toBe("Harga Tidak Timpang");
  await page.goto(`/pengadaan/${JETTY.id}?tab=harga`);
  await expect(
    page.getByRole("heading", { name: "Pilih vendor untuk melihat hasil Harga Timpang." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  await page.getByRole("link", { name: "Bank Data OE", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dokumen historis", exact: true })).toBeVisible();
  await capture(page, "bank-documents");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("link", { name: /Kalkulator OE/ }).click();
  await estimate(page, "Pengecatan tangki", "m²", "10");
  await expect(page.getByRole("heading", { name: "Hasil estimasi", exact: true })).toBeVisible();
  await capture(page, "bank-estimate");
  await page.getByRole("link", { name: "Riwayat & Statistik", exact: true }).click();
  // Statistics and activity share one page without tabs.
  await expect(page.getByRole("region", { name: "Ringkasan riwayat", exact: true })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  // The estimate just made must be counted before the figures are captured.
  await expect(page.getByRole("cell", { name: /^Estimasi .* selesai$/ }).first()).toBeVisible();
  await capture(page, "history-statistics");
  expect(errors).toEqual([]);
  expect(outbound).toEqual([]);
});

test("real file upload rejects unsupported bytes and accepts registered PDF through review", async ({
  page,
}) => {
  await page.goto(`/pengadaan/${JETTY.id}?tab=dokumen`);
  // A new vendor has an empty Form A5 slot in the document picker.
  const vendor = `${lumut.name} Uji Unggah`;
  await page.getByRole("button", { name: "Tambah vendor", exact: true }).click();
  await page.getByRole("button", { name: "Isi nama vendor secara manual", exact: true }).click();
  await page.getByLabel("Nama badan usaha").fill(vendor);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Tambah vendor", exact: true })
    .click();
  await page.getByRole("link", { name: `${vendor} · Buka dokumen`, exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen", exact: true })).toBeVisible();
  const upload = page.getByLabel("Unggah Form A5", { exact: true });
  await expect(upload).toHaveAttribute("accept", ".pdf");
  await upload.setInputFiles({
    name: "invalid.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a supported PDF"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await upload.setInputFiles(path.resolve("public/files", lumut.a5));
  await expect(page).toHaveURL(/\/review\/doc-/);
  await expect(page.getByLabel("Harga Penawaran Barang")).toHaveValue("2.529.301.000");
  await expect(page.locator("embed.review-pdf-preview")).toHaveAttribute(
    "src",
    `/files/${lumut.a5}`,
  );
  await expect(page.getByRole("heading", { name: lumut.a5, exact: true })).toBeVisible();
  await click(page, "Kembali ke pengadaan");
  await page
    .getByRole("dialog", { name: "Simpan sebagai draf atau buang?" })
    .getByRole("button", { name: "Simpan sebagai draf", exact: true })
    .click();
  await expect(page).toHaveURL(/tab=dokumen&vendor=/);
  await expect(
    page
      .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
      .getByRole("link", { name: "Buka Form A5", exact: true }),
  ).toBeVisible();
});

test("motion preference removes nonessential movement and active motion preserves navigation", async ({
  page,
}) => {
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(
    true,
  );
  const durations = await page.locator(".sidebar, .page").evaluateAll((elements) =>
    elements
      .map((element) => {
        const style = getComputedStyle(element);
        return [...style.transitionDuration.split(","), ...style.animationDuration.split(",")].map(
          (value) => parseFloat(value),
        );
      })
      .flat(),
  );
  expect(durations.every((duration) => duration <= 0.001)).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await click(page, "Ringkas navigasi");
  await page
    .getByRole("navigation", { name: "Navigasi utama" })
    .getByRole("link", { name: "Bank Data OE" })
    .click();
  await expect(page.getByRole("heading", { name: "Bank Data OE", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dokumen historis", exact: true })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("historical XLSX upload requires metadata and confirmation before publication", async ({
  page,
}) => {
  await page.goto("/bank");
  await click(page, "Tambah OE Historis");
  await page
    .getByRole("dialog", { name: "Tambah OE Historis" })
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Perbaikan-Dermaga.xlsx"));
  await expect(page.getByRole("heading", { name: "Review dokumen historis" })).toBeVisible();
  await expect(
    page.getByRole("cell", {
      name: "Penyusunan rencana mutu, rencana K3, dan metode kerja",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Publikasikan", exact: true })).toBeDisabled();
  await expect(page.locator(".btn.primary:visible")).toHaveText(["Publikasikan"]);
  await pickFungsi(page);
  await page.getByLabel("Periode").fill("2023");
  await click(page, "Simpan metadata");
  await click(page, "Konfirmasi");
  await click(page, "Publikasikan");
  await expect(page.getByText("Dokumen telah ditambahkan ke Bank Data OE.")).toBeVisible();
  // Its rows are Referensi Historis now: the Kalkulator OE finds the one it holds.
  await page.getByRole("link", { name: /Kalkulator OE/ }).click();
  await estimate(page, "pembongkaran fender karet", "bh", "12");
  const references = page.getByRole("table", { name: "Acuan harga" });
  await expect(references.getByRole("row")).toHaveCount(2);
  await expect(references).toContainText("OE-Perbaikan-Dermaga.xlsx");
  await expect(references).toContainText("2023");
  await expect(
    page
      .getByRole("region", { name: "Hasil estimasi" })
      .locator("strong", { hasText: "Rp32.769.600" }),
  ).toBeVisible();
});

test("procurement search and sorting reflect created records", async ({ page }) => {
  await page.goto("/pengadaan");
  const rows = procurementRows(procurementList(page));
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  for (let index = 1; index <= 4; index++) {
    await click(page, "Tambah pengadaan");
    await page.getByLabel("Nama pengadaan", { exact: true }).fill(`Pengadaan acceptance ${index}`);
    await fillProcurementKind(page);
    await click(page, "Buat pengadaan");
    await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  }
  // Every Pengadaan is in the one list, without pages.
  await expect(rows).toHaveCount(before + 4);
  await expect(page.getByRole("button", { name: "Selanjutnya", exact: true })).toHaveCount(0);
  await expect(rows.filter({ hasText: "Pengadaan acceptance" })).toHaveCount(4);
  await page
    .getByRole("group", { name: "Urutkan pengadaan", exact: true })
    .getByRole("button", { name: "A–Z", exact: true })
    .click();
  await expect(page).toHaveURL(/urut=nama/);
  const names = await rows.allInnerTexts();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "id")));
  await page
    .getByRole("region", { name: "Daftar pengadaan", exact: true })
    .getByRole("textbox", { name: "Cari pengadaan", exact: true })
    .fill("acceptance");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Pengadaan acceptance 1");
  await expect(page).toHaveURL(/cari=acceptance/);
});

test("direct routes and navigation load the same styles and preserve tab drafts", async ({
  page,
  context,
}) => {
  const direct = await context.newPage();
  async function compareStyles(url: string, ready: string, selectors: string[]) {
    await expect(page.getByRole("heading", { name: ready, exact: true })).toBeVisible();
    await direct.goto(url);
    await expect(direct.getByRole("heading", { name: ready, exact: true })).toBeVisible();
    const read = (target: Page) =>
      target.evaluate(
        (selectors) =>
          selectors.map((selector) => {
            const element = document.querySelector(selector);
            if (!element) throw new Error(`Missing style probe: ${selector}`);
            const css = getComputedStyle(element);
            return [
              css.fontFamily,
              css.fontSize,
              css.color,
              css.backgroundColor,
              css.borderRadius,
              css.padding,
              css.display,
            ];
          }),
        selectors,
      );
    expect(await read(page)).toEqual(await read(direct));
  }
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigasi utama" })
    .getByRole("link", { name: "Bank Data OE" })
    .click();
  await compareStyles("/bank", "Dokumen historis", [".topbar", ".bank-page .panel", ".bank-tools"]);
  await page.getByRole("link", { name: /Kalkulator OE/ }).click();
  await compareStyles("/bank/kalkulator", "Kalkulator OE", [
    ".topbar",
    ".bank-calculator",
    ".bank-calculator-form",
  ]);
  await page.getByLabel("Kuantitas", { exact: true }).fill("100");
  await expect(page.getByLabel("Kuantitas", { exact: true })).toHaveValue("100");
  await page
    .getByRole("navigation", { name: "Navigasi utama" })
    .getByRole("link", { name: "Riwayat & Statistik" })
    .click();
  await compareStyles("/riwayat", "Aktivitas per hari", [
    ".topbar",
    ".history-figures",
    ".history-card",
    ".history-table",
  ]);
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await openProcurement(page, PIPELINE.name);
  await tab(page, "HEA");
  await compareStyles(`/pengadaan/${PIPELINE.id}?tab=hea`, "Leaderboard HEA", [".panel", ".table"]);
  await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await openProcurement(page, JETTY.name);
  await openA5Review(page);
  const review = await reviewPath(context, JETTY.id, lumut.a5, lumut.id);
  await compareStyles(review, lumut.a5, [".focus-head", ".review-editor", ".review-source"]);
  await direct.close();
});

test("the whole application renders in the self-hosted Inter font", async ({ page }) => {
  const fontRequests: string[] = [];
  page.on("response", (response) => {
    if (/\/fonts\//.test(response.url()) && response.ok()) fontRequests.push(response.url());
  });
  for (const route of ["/", "/pengadaan", "/bank", "/riwayat", "/pengaturan", "/bantuan"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const rendered = await page.evaluate(() => ({
      interLoaded: [...document.fonts].some(
        (face) => face.family.replaceAll('"', "") === "Inter" && face.status === "loaded",
      ),
      families: [document.body, document.querySelector("h1")!, document.querySelector("button")!]
        .map((element) => getComputedStyle(element).fontFamily.split(",")[0].replaceAll('"', ""))
        .filter((family) => family !== "Inter"),
      rootSize: getComputedStyle(document.documentElement).fontSize,
    }));
    expect(rendered, route).toEqual({ interLoaded: true, families: [], rootSize: "16px" });
  }
  expect(fontRequests.some((url) => url.endsWith("/fonts/InterVariable.woff2"))).toBe(true);
  expect(fontRequests.filter((url) => /jakarta/i.test(url))).toEqual([]);
});

test("each Aktivitas shows the Akun that did it, and another Akun records another name", async ({
  page,
}) => {
  const create = async (name: string) => {
    await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
    await click(page, "Tambah pengadaan");
    await page.getByLabel("Nama pengadaan", { exact: true }).fill(name);
    await fillProcurementKind(page);
    await click(page, "Buat pengadaan");
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
  };
  /** The "Oleh" cell of the Riwayat row for an Aktivitas. */
  const by = (summary: string) => {
    const table = page.getByRole("table", { name: "Aktivitas", exact: true });
    return table
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: summary, exact: true }) })
      .getByRole("cell")
      .nth(2);
  };
  await page.goto("/");
  await create("Pelaku Dewi");
  await page.getByRole("link", { name: "Riwayat & Statistik", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Oleh", exact: true })).toBeVisible();
  await expect(by("Pengadaan Pelaku Dewi dibuat")).toHaveText("Dewi Anggraini");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Aktivitas", exact: true }).getByRole("listitem").first(),
  ).toContainText("Dewi Anggraini");

  await page
    .getByRole("navigation", { name: "Navigasi umum" })
    .getByRole("button", { name: "Keluar", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Keluar dari PRISM?" })
    .getByRole("button", { name: "Keluar", exact: true })
    .click();
  await page.getByLabel("Email atau username").fill("bayu@contoh.test");
  await page.getByLabel("Password", { exact: true }).fill("Bayu-Prism-26");
  await click(page, "Masuk");
  await create("Pelaku Bayu");
  await page.getByRole("link", { name: "Riwayat & Statistik", exact: true }).click();
  await expect(by("Pengadaan Pelaku Bayu dibuat")).toHaveText("Bayu Pratama");
  await expect(by("Pengadaan Pelaku Dewi dibuat")).toHaveText("Dewi Anggraini");
});
