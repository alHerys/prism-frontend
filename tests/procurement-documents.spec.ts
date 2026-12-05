import { expect, test } from "./helpers/session";
import type { Page, TestInfo } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PIPELINE, TANK } from "./helpers/synthetic";
import { closeWorkStages, workStages } from "./helpers/work-stages";

const { tanjung } = PIPELINE.vendors;
const pipeline = `/pengadaan/${PIPELINE.id}`;

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("OE card and vendor layouts keep review links, document availability and real addition dates", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${pipeline}?tab=dokumen`);
  await expect(page.getByRole("heading", { name: PIPELINE.name, exact: true })).toBeVisible();
  await expect(page.locator(".procurement-heading-meta > div")).toHaveCount(5);
  await expect(page.locator(".procurement-heading-meta dd svg")).toHaveCount(5);
  await expect(
    page.getByRole("heading", { name: "Owner Estimate (OE)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Identitas pengadaan", exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator(".procurement-heading-meta time")).toHaveAttribute(
    "datetime",
    "2026-09-30T08:30:00+07:00",
  );
  await expect(page.locator(".procurement-identity-summary")).toHaveCount(0);
  const addButton = await page
    .getByRole("button", { name: "Tambah vendor", exact: true })
    .boundingBox();
  const tableToggle = await page.getByRole("button", { name: "Tabel", exact: true }).boundingBox();
  expect(addButton!.x + addButton!.width).toBeGreaterThanOrEqual(
    tableToggle!.x + tableToggle!.width,
  );
  await expect(page.locator(".owner-estimate-document")).toContainText(PIPELINE.oe);
  await expect(page.getByRole("navigation", { name: "Tahap pengadaan" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Unggah & verifikasi/ })).toHaveCount(0);
  await expect(page.locator(".owner-estimate-document .badge")).toHaveCount(0);
  await expect(page.locator(".owner-estimate-uploaded")).not.toContainText("Revisi");
  await expect(
    page.locator(".procurement-vendor-card").first().getByLabel("Form A5: buka dokumen"),
  ).toHaveCSS("color", "rgb(27, 122, 67)");
  await expect(
    page.locator(".procurement-vendor-card").last().getByLabel("Rincian Penawaran: buka dokumen"),
  ).toHaveCSS("color", "rgb(27, 122, 67)");
  await expect(page.getByRole("heading", { name: "Dokumen OE", exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Daftar Dokumen Vendor", exact: true }),
  ).toHaveCount(0);
  await capture(page, info, "documents-grid");
  const switcher = page.getByRole("group", { name: "Tampilan daftar vendor" });
  await switcher.getByRole("button", { name: "Tabel", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(switcher.getByRole("button", { name: "Tabel", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const table = page.getByRole("table", { name: "vendor", exact: true });
  const first = table.getByRole("row").filter({ hasText: tanjung.name });
  await expect(first.getByLabel("Form A5: buka dokumen")).toHaveClass(/success/);
  await expect(first.getByLabel("Rincian Penawaran: buka dokumen")).toHaveClass(/success/);
  const heading = await page.locator(".vendor-collection-header").boundingBox();
  const tableBounds = await table.boundingBox();
  expect(tableBounds!.y - heading!.y - heading!.height).toBeLessThanOrEqual(24);
  const headers = await table.getByRole("columnheader").all();
  const cells = await first.getByRole("cell").all();
  for (let column = 0; column < headers.length; column++) {
    const headerBox = await headers[column].boundingBox();
    const cellBox = await cells[column].boundingBox();
    expect(Math.abs(headerBox!.x - cellBox!.x)).toBeLessThan(1);
    expect(Math.abs(headerBox!.width - cellBox!.width)).toBeLessThan(1);
  }
  await capture(page, info, "documents-table");
  await table.getByRole("link", { name: `${tanjung.name} · Buka dokumen` }).click();
  await expect(page).toHaveURL(new RegExp(`vendor=${tanjung.id}`));
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen", exact: true })).toBeVisible();
  await page.goto(`${pipeline}?tab=dokumen`);
  await page.getByRole("button", { name: "Tambah vendor", exact: true }).click();
  await page.getByRole("button", { name: "Isi nama vendor secara manual", exact: true }).click();
  await page.getByLabel("Nama badan usaha").fill("Vendor Baru Review");
  await page
    .getByRole("dialog", { name: "Tambah vendor" })
    .getByRole("button", { name: "Tambah vendor", exact: true })
    .click();
  await page.getByRole("button", { name: "Tabel", exact: true }).click();
  const added = page
    .getByRole("table", { name: "vendor", exact: true })
    .getByRole("row")
    .filter({ hasText: "Vendor Baru Review" });
  await expect(added.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
  await expect(added.getByLabel("Form A5: belum tersedia")).toHaveClass(/error/);
  await expect(added.getByLabel("Rincian Penawaran: belum tersedia")).toHaveClass(/error/);
  await page.getByRole("button", { name: "Petak", exact: true }).click();
  await expect(
    page.locator(".procurement-vendor-card").last().getByLabel("Rincian Penawaran: belum tersedia"),
  ).toHaveCSS("color", "rgb(180, 35, 24)");
  expect(errors).toEqual([]);
});

test("OE deletion requires confirmation, supports cancel and permits a freshly reviewed upload", async ({
  page,
}, info) => {
  await page.goto(`${pipeline}?tab=dokumen`);
  await page.getByRole("button", { name: "Ganti OE", exact: true }).click();
  const remove = page.getByRole("button", { name: "Hapus", exact: true });
  await expect(remove).toHaveCSS("color", "rgb(180, 35, 24)");
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Hapus OE?" });
  await expect(dialog).toContainText(PIPELINE.oe);
  await capture(page, info, "documents-delete-confirmation");
  await dialog.getByRole("button", { name: "Batal", exact: true }).click();
  await expect(page.locator(".owner-estimate-document")).toContainText(PIPELINE.oe);
  await expect(remove).toBeFocused();
  await remove.click();
  await dialog.getByRole("button", { name: "Hapus OE", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Unggah Owner Estimate (OE)", exact: true }),
  ).toBeVisible();
  // Without an OE only Harga Timpang is locked; HEA keeps its result.
  const stages = await workStages(page);
  await expect(stages.getByRole("link", { name: /^Harga Timpang / })).toContainText(
    "Butuh OE terkonfirmasi",
  );
  await expect(stages.getByRole("link", { name: /^HEA / })).toContainText("Hasil lengkap");
  await closeWorkStages(page);
  await page
    .getByLabel("Pilih berkas dokumen", { exact: true })
    .setInputFiles(path.resolve(`public/files/${PIPELINE.oe}`));
  await expect(page).toHaveURL(/\/review\/doc-/);
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Konfirmasi Data", exact: true })).toHaveCount(0);
});

test("OE replacement survives failure, requires review, preserves old evidence and supports an empty procurement", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${pipeline}?tab=dokumen`);
  const card = page.locator(".upload-card");
  const oldReview = await card
    .getByRole("link", { name: "Lihat", exact: true })
    .getAttribute("href");
  await card.getByRole("link", { name: "Lihat", exact: true }).click();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await card.getByRole("button", { name: "Ganti OE", exact: true }).click();
  const replacement = page.getByRole("dialog", { name: "Ganti Owner Estimate (OE)" });
  await expect(replacement).toBeVisible();
  await expect(
    card.getByRole("button", { name: "Ganti OE", exact: true, includeHidden: true }),
  ).toBeVisible();
  await capture(page, info, "documents-replace");
  await expect(replacement.getByRole("heading")).toContainText("Ganti Owner Estimate (OE)");
  await expect(replacement.getByRole("heading").locator("svg")).toHaveCount(1);
  await expect(replacement.getByRole("button", { name: "Tutup", exact: true })).toHaveCount(0);
  const zone = await replacement.locator(".upload-zone").boundingBox();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.mouse.click(zone!.x + 16, zone!.y + 16);
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "invalid.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(card).toContainText(PIPELINE.oe);
  const zoneBounds = await replacement.locator(".upload-zone").boundingBox();
  const errorBounds = await replacement.getByRole("alert").boundingBox();
  expect(errorBounds!.y - (zoneBounds!.y + zoneBounds!.height)).toBeGreaterThanOrEqual(16);
  await capture(page, info, "documents-replace-error");
  await page
    .getByRole("dialog", { name: "Ganti Owner Estimate (OE)" })
    .getByRole("button", { name: "Tutup ganti OE" })
    .click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Pilih berkas OE terbaru", { exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Ganti OE", exact: true }).click();
  await page.getByLabel("Pilih berkas OE terbaru", { exact: true }).setInputFiles({
    name: "OE-Terbaru.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await readFile(path.resolve(`public/files/${PIPELINE.oe}`)),
  });
  await expect(page).toHaveURL(/\/review\/doc-/);
  await expect(page.locator(".oe-review-header")).toContainText("OE-Terbaru.xlsx");
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  // Leaving no longer confirms the replacement; "Konfirmasi" confirms it and goes back.
  await page.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await expect(card).toContainText("OE-Terbaru.xlsx");
  await expect(card.locator(".badge")).toHaveCount(0);
  await expect(page.getByLabel("Pilih berkas dokumen", { exact: true })).toHaveCount(0);
  await card.getByRole("link", { name: "Lihat", exact: true }).click();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(card.locator(".badge")).toHaveCount(0);
  // Browser Back preserves the in-memory runtime and the archived source.
  for (let step = 0; step < 6 && !page.url().endsWith(oldReview!); step++) await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${oldReview}$`));
  await expect(page.getByText("Data ditampilkan sebagai arsip", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit OE", exact: true })).toBeDisabled();
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  await page.goto(`/pengadaan/${TANK.id}?tab=dokumen`);
  await expect(
    page.getByRole("heading", { name: "Unggah Owner Estimate (OE)", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Pilih berkas dokumen", { exact: true })).toHaveAttribute(
    "accept",
    ".xlsx,.xlsm,.xls",
  );
  expect(errors).toEqual([]);
});

test("vendor document dialog supports available, mixed and empty slots and returns from review", async ({
  page,
}, info) => {
  await page.goto(`${pipeline}?tab=dokumen`);
  await page.getByRole("link", { name: `${tanjung.name} · Buka dokumen`, exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
  await expect(dialog.getByRole("link", { name: "Buka Form A5", exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Buka Rincian Penawaran", exact: true }),
  ).toBeVisible();
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await expect(dialog).not.toHaveAttribute("aria-describedby");
  const divider = await dialog.locator(":scope > h2").evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return {
      left: parseFloat(style.left),
      width: parseFloat(style.width),
      headingWidth: element.getBoundingClientRect().width,
    };
  });
  expect(divider.left).toBe(0);
  expect(Math.abs(divider.width - divider.headingWidth)).toBeLessThan(1);
  await expect(dialog.getByRole("heading", { name: "Pilih Dokumen", exact: true })).toHaveCSS(
    "text-align",
    "center",
  );
  await expect(dialog.getByRole("button", { name: "Tutup", exact: true })).toHaveCount(0);
  await expect(dialog.locator(".vendor-document-caption > span").first()).toHaveText("Buka");
  await capture(page, info, "vendor-documents-available");
  await dialog.getByRole("link", { name: "Buka Form A5", exact: true }).click();
  await expect(page.getByRole("heading", { name: tanjung.a5, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  // Pemeliharaan Tangki Timbun has Form A5 but no Penawaran: a mixed slot.
  await page.goto(`/pengadaan/${TANK.id}?tab=dokumen`);
  await page.getByRole("button", { name: "Tabel", exact: true }).click();
  const mixedRow = page.getByRole("row").filter({ hasText: TANK.vendors.sungai.name });
  await expect(mixedRow.locator(".vendor-documents-cell > svg")).toHaveCount(1);
  await mixedRow.locator("td").nth(1).scrollIntoViewIfNeeded();
  const dateCell = await mixedRow.locator("td").nth(1).boundingBox();
  await page.mouse.click(dateCell!.x + dateCell!.width / 2, dateCell!.y + dateCell!.height / 2);
  dialog = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
  await expect(dialog.getByRole("link", { name: "Buka Form A5", exact: true })).toBeVisible();
  await expect(dialog.getByLabel("Unggah Rincian Penawaran", { exact: true })).toHaveAttribute(
    "accept",
    ".xlsx,.xlsm,.xls",
  );
  await capture(page, info, "vendor-documents-mixed");
  await dialog.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await page.goto(`${pipeline}?tab=dokumen`);
  await page.getByRole("button", { name: "Tabel", exact: true }).click();
  await page.getByRole("button", { name: "Tambah vendor", exact: true }).click();
  await page.getByRole("button", { name: "Isi nama vendor secara manual", exact: true }).click();
  await page.getByLabel("Nama badan usaha").fill("Vendor Dokumen Baru");
  await page
    .getByRole("dialog", { name: "Tambah vendor", exact: true })
    .getByRole("button", { name: "Tambah vendor", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Tambah vendor", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Vendor Dokumen Baru · Buka dokumen", exact: true }).focus();
  await page.keyboard.press("Space");
  dialog = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
  await expect(dialog.getByLabel("Unggah Form A5", { exact: true })).toHaveAttribute(
    "accept",
    ".pdf",
  );
  await expect(dialog.getByLabel("Unggah Rincian Penawaran", { exact: true })).toHaveAttribute(
    "accept",
    ".xlsx,.xlsm,.xls",
  );
  await capture(page, info, "vendor-documents-empty");
  await dialog.getByLabel("Unggah Form A5", { exact: true }).setInputFiles({
    name: "invalid.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("invalid"),
  });
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog
    .getByLabel("Unggah Form A5", { exact: true })
    .setInputFiles(path.resolve(`public/files/${tanjung.a5}`));
  await expect(page).toHaveURL(/\/review\/doc-/);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  // An unconfirmed upload is kept as a draft on leaving.
  const unconfirmed = page.getByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  await unconfirmed.getByRole("button", { name: "Simpan sebagai draf", exact: true }).click();
  await expect(dialog.getByRole("link", { name: "Buka Form A5", exact: true })).toBeVisible();
  await dialog
    .getByLabel("Unggah Rincian Penawaran", { exact: true })
    .setInputFiles(path.resolve(`public/files/${tanjung.offer}`));
  await expect(page.locator(".oe-review-title")).toContainText(tanjung.offer);
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await unconfirmed.getByRole("button", { name: "Simpan sebagai draf", exact: true }).click();
  await expect(
    dialog.getByRole("link", { name: "Buka Rincian Penawaran", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.goto(`${pipeline}/vendor/${tanjung.id}`);
  await expect(page).toHaveURL(new RegExp(`tab=dokumen&vendor=${tanjung.id}`));
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen", exact: true })).toBeVisible();
});
