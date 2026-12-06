import { test, expect } from "./helpers/session";
import { procurementRows } from "./helpers/procurement-list";
import type { Page, TestInfo } from "@playwright/test";
import path from "node:path";
import ExcelJS from "exceljs";
import { JETTY } from "./helpers/synthetic";
import { fillProcurementKind, pickFungsi } from "./helpers/fungsi";

const file = (name: string) => path.resolve("public/files", name);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const { karang, lumut } = JETTY.vendors;
/** Confirms the Form A5, with any correction saved, then leaves the review screen. */
async function leaveReview(page: Page) {
  // Unchanged figures are confirmed with "Konfirmasi", a correction with "Simpan".
  await page.getByRole("button", { name: /^(Konfirmasi|Simpan)$/ }).click();
  await expect(button(page, "Simpan")).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /Saya telah memeriksa/ })).toHaveCount(0);
  await button(page, "Kembali ke pengadaan").click();
  await expect(page.getByRole("dialog", { name: "Perubahan belum disimpan" })).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/review\//);
}
async function closeVendorDocuments(page: Page) {
  await button(page, "Tutup dokumen vendor").click();
  // Focus returns to the opener when the dialog finishes closing; type only after that.
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function upload(page: Page, name: string, label = "Pilih berkas dokumen") {
  // Observe the real 450ms progress state before selecting a file. Polling after
  // setInputFiles can miss it when Chrome is busy; production timing stays intact.
  await page.evaluate(() => {
    document.documentElement.removeAttribute("data-upload-progress-seen");
    const observer = new MutationObserver(() => {
      const visible = [...document.querySelectorAll('[role="status"]')].some(
        (element) =>
          element.textContent?.includes("Menyiapkan kandidat data") &&
          element.getClientRects().length > 0,
      );
      if (visible) {
        document.documentElement.setAttribute("data-upload-progress-seen", "true");
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByLabel(label, { exact: true }).setInputFiles(file(name));
  if (!name.endsWith(".xlsx"))
    await expect(page.locator("html")).toHaveAttribute("data-upload-progress-seen", "true");
  await expect(page).toHaveURL(/\/review\/doc-/);
}
async function exportRows(page: Page, info: TestInfo, name: string) {
  const pending = page.waitForEvent("download");
  await button(page, "Ekspor Excel").click();
  const downloaded = await pending;
  const destination = info.outputPath(name + ".xlsx");
  await downloaded.saveAs(destination);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(destination);
  expect(workbook.worksheets.map((s) => s.name)).toEqual([
    ...(name === "hea" ? ["Perhitungan HEA"] : []),
    "Keterangan",
    "Ringkasan",
    "Rincian",
    "Jejak Sumber",
  ]);
  return JSON.stringify(workbook.getWorksheet("Rincian")!.getSheetValues());
}

test("workflow lengkap: unggah PDF/Excel, koreksi, HEA, Harga Timpang, snapshot dan ekspor", async ({
  page,
  baseURL,
}, info) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    // Chrome's built-in PDF viewer loads chrome:// resources locally.
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).origin !== new URL(baseURL!).origin
    )
      external.push(request.url());
  });
  await page.goto("/pengadaan");
  await button(page, "Tambah pengadaan").click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Perbaikan Dermaga Uji Regresi");
  await fillProcurementKind(page);
  await button(page, "Buat pengadaan").click();
  // A new Pengadaan opens on Drive; uploads are under "Unggah manual".
  await expect(
    page.getByRole("heading", { level: 1, name: "Perbaikan Dermaga Uji Regresi" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Unggah manual", exact: true }).click();
  // Dokumen: OE and vendors.
  await expect(
    page.getByRole("heading", { name: "Unggah Owner Estimate (OE)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Identitas dan vendor" })).toBeVisible();
  // Every Tahap Kerja opens; HEA stays locked until a Form A5 counts.
  const stage = (name: string) =>
    page
      .getByRole("navigation", { name: "Tahap Kerja" })
      .getByRole("link", { name: new RegExp(`^${name} `) });
  await expect(stage("HEA")).toContainText("Butuh Form A5 terkonfirmasi");
  await stage("HEA").click();
  const heaLock = page.getByRole("region", { name: "Evaluasi HEA belum tersedia" });
  await expect(heaLock).toContainText("Unggah Form A5 vendor");
  await expect(page.getByLabel("Preferensi barang (%)")).toHaveCount(0);
  await page.getByRole("link", { name: "Buka Dokumen", exact: true }).click();
  for (const name of [karang.name, lumut.name]) {
    await button(page, "Tambah vendor").click();
    await page.getByRole("button", { name: "Isi nama vendor secara manual", exact: true }).click();
    await page.getByLabel("Nama badan usaha").fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Tambah vendor" }).click();
  }
  await page.getByRole("link", { name: `${karang.name} · Buka dokumen`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pilih Dokumen", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen" })).toBeVisible();
  await expect(page.getByLabel("Pemilik dokumen")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("vendor.png"), fullPage: true });
  await page.getByLabel("Unggah Form A5", { exact: true }).setInputFiles({
    name: "invalid.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("unknown bytes"),
  });
  await expect(page.getByRole("alert")).toContainText("belum didukung");
  await upload(page, karang.a5, "Unggah Form A5");
  await expect(page.getByLabel("Harga Penawaran Barang")).toHaveValue("2.526.485.000");
  await expect(page.locator("embed.review-pdf-preview")).toHaveAttribute(
    "src",
    `/files/${karang.a5}`,
  );
  await expect(page.getByRole("navigation", { name: "Progres evaluasi" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("review-pdf.png"), fullPage: true });
  await leaveReview(page);
  await closeVendorDocuments(page);
  await stage("HEA").click();
  await expect(heaLock).toHaveCount(0);
  await expect(page.getByLabel("Preferensi barang (%)")).toBeVisible();
  await stage("Dokumen").click();
  await page.getByRole("link", { name: `${lumut.name} · Buka dokumen`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pilih Dokumen", exact: true })).toBeVisible();
  await upload(page, lumut.a5, "Unggah Form A5");
  // The reading gives TKDN Jasa 21,6%; the Form A5 prints 31,6%.
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("21,6");
  await page.getByLabel("TKDN jasa (%)").fill("31.6");
  await leaveReview(page);
  await closeVendorDocuments(page);
  await stage("HEA").click();
  await page.getByLabel("Preferensi barang (%)").fill("15");
  await page.getByLabel("Preferensi jasa (%)").fill("7,5");
  await button(page, "Simpan").click();
  await expect(page.getByRole("heading", { name: "Leaderboard HEA" })).toBeVisible();
  // scripts/hea-oracle.py (Python Decimal, precision 50): the corrected Lumut ranks first.
  const board = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
  await expect(board.locator("tbody tr").first()).toContainText(lumut.name);
  const rows = await exportRows(page, info, "hea");
  expect(rows).toContain("4121217587.9198015661097479848443603459697102702025");
  expect(rows).toContain("4177475925.8227694920040068804630002237783192423423");
  // Leaving no longer confirms a table; "Konfirmasi" confirms it and goes back.
  await stage("Dokumen").click();
  await upload(page, JETTY.oe);
  await button(page, "Konfirmasi").click();
  await expect(page).not.toHaveURL(/\/review\//);
  await page.getByRole("link", { name: `${karang.name} · Buka dokumen`, exact: true }).click();
  await upload(page, karang.offer, "Unggah Rincian Penawaran");
  await button(page, "Konfirmasi").click();
  await expect(page).not.toHaveURL(/\/review\//);
  await closeVendorDocuments(page);
  await stage("Harga Timpang").click();
  await expect(
    page.getByRole("heading", { name: "Pilih vendor untuk melihat hasil Harga Timpang." }),
  ).toBeVisible();
  await stage("HEA").click();
  await expect(page.getByRole("heading", { name: "Leaderboard HEA" })).toBeVisible();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pengadaan tidak ditemukan" })).toBeVisible();
});

test("Bank Data: Excel historis, publikasi dan estimasi otomatis", async ({ page }) => {
  await page.goto("/bank");
  await button(page, "Tambah OE Historis").click();
  // OE-Historis 2024–2026 are already in Bank Data OE; an older OE in the same format is new.
  await page
    .getByRole("dialog", { name: "Tambah OE Historis" })
    .getByLabel("Pilih OE historis")
    .setInputFiles(file("OE-Perbaikan-Dermaga.xlsx"));
  await expect(page.getByRole("heading", { name: "Review dokumen historis" })).toBeVisible();
  await pickFungsi(page);
  await page.getByLabel("Periode").fill("2023");
  await button(page, "Simpan metadata").click();
  await button(page, "Konfirmasi").click();
  await button(page, "Publikasikan").click();
  await expect(page.getByText("Dokumen telah ditambahkan ke Bank Data OE.")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("link", { name: /Kalkulator OE/ }).click();
  await page.getByLabel("Uraian pekerjaan").fill("Pengecatan tangki");
  await page.getByRole("combobox", { name: "Satuan", exact: true }).click();
  await page.getByRole("option", { name: "m²", exact: true }).click();
  await page.getByLabel("Kuantitas", { exact: true }).fill("10");
  await button(page, "Hitung estimasi").click();
  await expect(page.getByRole("heading", { name: "Hasil estimasi" })).toBeVisible();
  await expect(page.locator(".bank-result-total")).toBeVisible();
});

test("annotation cleanup: procurement list and one-page history", async ({ page }, info) => {
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/pengadaan");
    // The list replaced the table: no table, columns or pagination remain.
    const list = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
    await expect(procurementRows(list).first()).toBeVisible();
    await expect(page.locator(".procurement-table")).toHaveCount(0);
    await expect(list.getByRole("columnheader")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: info.outputPath(`procurement-${width}.png`), fullPage: true });
    await page.goto("/bank");
    await expect(
      page.getByRole("heading", { name: "Dokumen historis", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: info.outputPath(`bank-${width}.png`), fullPage: true });
    await page.goto("/riwayat");
    await expect(
      page.getByRole("region", { name: "Ringkasan riwayat", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: info.outputPath(`history-${width}.png`), fullPage: true });
  }
});
