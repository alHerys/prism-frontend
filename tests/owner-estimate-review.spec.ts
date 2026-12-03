import { expect, test } from "./helpers/session";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { PIPELINE } from "./helpers/synthetic";

// Rows of the Rincian OE sheet: 12 is Item Pekerjaan 1.1.1 (Jasa only), 13 is 1.1.2 with the
// Keterangan Pekerjaan on 14, 22 is 1.3.1 (Material and Jasa), 23 is 1.3.2, 38 is SUBTOTAL BAB I and
// 263 TOTAL.
const row = (page: Page, sourceRow: number) =>
  page.getByRole("tree", { name: "Daftar item" }).locator(`[data-source-row="${sourceRow}"]`);
const cell = (page: Page, sourceRow = 22, field = "material") =>
  row(page, sourceRow).locator(`[data-field="${field}"]`).first();
const editorLabel = "Jumlah Harga Material 1.3.1";
const search = (page: Page) => page.getByRole("textbox", { name: "Cari item", exact: true });
async function open(page: Page) {
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=ringkasan`);
  await page
    .locator(".owner-estimate-document")
    .getByRole("link", { name: "Lihat", exact: true })
    .click();
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
}
async function change(page: Page, value: string) {
  const editor = page.getByLabel(editorLabel, { exact: true });
  await editor.fill(value);
  await editor.press("Tab");
}
const file = () => readFile(`public/files/${PIPELINE.oe}`);

test("read-only uraian tree shows Jumlah, Keterangan under their item, and a header that stays", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  const tree = page.getByRole("tree", { name: "Daftar item" });
  await expect(tree.locator("input,textarea")).toHaveCount(0);
  await expect(page.getByRole("treegrid")).toHaveCount(0);
  await expect(page.locator(".work-tree-head")).toContainText("Jumlah Material");
  await expect(page.locator(".work-tree-head")).not.toContainText("Harga Satuan");
  await expect(page.getByRole("treeitem", { name: /^1\.3\.1 / })).toBeVisible();
  await expect(cell(page)).toHaveText("Rp37.826.300");
  await expect(cell(page, 12)).toHaveText("—");
  await expect(cell(page, 12, "services")).toHaveText("Rp18.200.300");
  // The Keterangan Pekerjaan sits under its Item Pekerjaan.
  await expect(row(page, 13).locator('[data-source-row="14"]')).toBeVisible();
  // SUBTOTAL BAB I closes Bab I and TOTAL the table: bold, with Jumlah, without Satuan or Volume.
  const bab = page.getByRole("treeitem", { name: /^I / }).locator("xpath=ancestor::li[1]");
  await expect(bab.getByRole("treeitem").last()).toHaveAccessibleName("SUBTOTAL BAB I");
  await expect(cell(page, 38)).toHaveText("Rp184.180.400");
  await expect(row(page, 38)).not.toContainText("—");
  await expect(row(page, 38)).toHaveCSS("font-weight", "600");
  await expect(page.getByRole("treeitem").last()).toHaveAccessibleName("TOTAL");
  await expect(cell(page, 263, "services")).toHaveText("Rp2.236.181.400");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("oe-view.png"), fullPage: false });
  // Only the rows scroll; the column header stays.
  const scroll = page.locator(".work-tree-scroll");
  const header = page.locator(".work-tree-head");
  const start = await header.boundingBox();
  await scroll.evaluate((el) => {
    el.scrollTop = 400;
  });
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(Math.abs(start!.y - (await header.boundingBox())!.y)).toBeLessThan(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // A Kelompok Pekerjaan folds; Ciutkan semua folds them all.
  await page.getByRole("button", { name: "Ciutkan semua", exact: true }).click();
  await expect(page.getByRole("treeitem", { name: /^1\.3\.1 / })).toHaveCount(0);
  await page.getByRole("button", { name: "Buka semua", exact: true }).click();
  // A Keterangan Pekerjaan found by search keeps its Item Pekerjaan.
  await search(page).fill("rangkap");
  await expect(row(page, 13)).toContainText("Pembuatan gambar kerja");
  await expect(row(page, 14)).toContainText("rangkap");
  await search(page).fill("tidak cocok");
  await expect(page.getByText("Tidak ada item yang cocok.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("edits in place with the keyboard, keeps drafts, undoes a cell and offers all three dirty-leave choices", async ({
  page,
}, info) => {
  await open(page);
  await page.getByRole("button", { name: "Edit OE", exact: true }).click();
  const editor = page.getByLabel(editorLabel, { exact: true });
  await expect(editor).toHaveValue("Rp37.826.300");
  await editor.focus();
  await expect(editor).toHaveValue("37826300");
  await editor.fill("300.000");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveValue("37826300");
  await expect(page.getByRole("button", { name: "Simpan Perubahan", exact: true })).toHaveCount(0);
  await change(page, "300.000,123456789");
  await expect(page.getByLabel("Jumlah Harga Jasa 1.3.1", { exact: true })).toBeFocused();
  await expect(editor).toHaveValue("Rp300.000,12");
  await page.keyboard.press("Shift+Tab");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cell(page, 23).locator("input")).toBeFocused();
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await expect(page.getByText("1 sel diubah", { exact: true })).toBeVisible();
  // Satuan and Volume stay as read: an Item Pekerjaan has two boxes for its Jumlah, no more.
  await expect(row(page, 22).locator("input")).toHaveCount(2);
  // A subtotal is corrected like any row: its Uraian and both Jumlah.
  await expect(row(page, 38).locator("input")).toHaveCount(2);
  await expect(page.getByLabel("Uraian Pekerjaan baris 38", { exact: true })).toHaveValue(
    "SUBTOTAL BAB I",
  );
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Perubahan belum disimpan" });
  await dialog.getByRole("button", { name: "Lanjut Mengedit", exact: true }).click();
  await expect(editor).toHaveValue("Rp300.000,12");
  await page.goBack();
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath("oe-unsaved.png"), fullPage: false });
  await dialog.getByRole("button", { name: "Lanjut Mengedit", exact: true }).click();
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Buang Perubahan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit OE", exact: true })).toBeVisible();
  await expect(cell(page)).toHaveText("Rp37.826.300");
  await page.getByRole("button", { name: "Edit OE", exact: true }).click();
  await change(page, "300.000,123456789");
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("button", { name: "Edit OE", exact: true })).toBeVisible();
  await expect(cell(page)).toHaveText("Rp300.000,12");
  await page.getByRole("button", { name: "Edit OE", exact: true }).click();
  await change(page, "300.000");
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await dialog.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(page).not.toHaveURL(/review/);
  await page
    .locator(".owner-estimate-document")
    .getByRole("link", { name: "Lihat", exact: true })
    .click();
  await expect(cell(page)).toHaveText("Rp300.000");
  await expect(page.getByRole("button", { name: "Konfirmasi Data", exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("tree", { name: "Daftar item" }).locator("input,textarea"),
  ).toHaveCount(0);
});

test("invalid values hidden by a search open and take focus without losing the draft", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Edit OE", exact: true }).click();
  await change(page, "-1");
  await search(page).fill("tidak cocok");
  await page.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  const input = page.getByLabel(editorLabel, { exact: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("-1");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(search(page)).toHaveValue("");
  await input.fill("37.826.300");
  await input.press("Tab");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("actual upload chooses between detail sheets before replacement and confirms without a second dialog", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=ringkasan`);
  await page.getByRole("button", { name: "Ganti OE", exact: true }).click();
  const upload = page.getByLabel("Pilih berkas OE terbaru", { exact: true });
  await upload.setInputFiles({
    name: "invalid.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toContainText("tidak dapat dibaca");
  const zip = await JSZip.loadAsync(await file());
  const wb = await zip.file("xl/workbook.xml")!.async("string");
  const rel = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  zip.file(
    "xl/workbook.xml",
    wb.replace("</sheets>", '<sheet name="Pilihan kedua" sheetId="3" r:id="rIdExtra"/></sheets>'),
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    rel.replace(
      "</Relationships>",
      '<Relationship Id="rIdExtra" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>',
    ),
  );
  // Item 1.3.1 gets another Material price.
  const detail = (await zip.file("xl/worksheets/sheet2.xml")!.async("string"))
    .replace(/<c r="G22"([^>]*)><v>37826300<\/v>/, '<c r="G22"$1><v>300000</v>')
    .replace(/(<c r="I22"[^>]*><f>[^<]*<\/f>)<v>37826300<\/v>/, "$1<v>300000</v>");
  zip.file("xl/worksheets/sheet3.xml", detail);
  await upload.setInputFiles({
    name: "OE Pilihan.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  const choice = page.getByRole("dialog", { name: "Pilih tabel rincian" });
  await expect(choice).toBeVisible();
  await expect(page.locator(".owner-estimate-document")).toContainText(PIPELINE.oe);
  await choice.getByRole("radio", { name: /^Pilihan kedua/ }).click();
  await choice.getByRole("button", { name: "Gunakan tabel Pilihan kedua", exact: true }).click();
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  await expect(cell(page)).toHaveText("Rp300.000");
  const source = page.getByRole("link", { name: "Buka berkas asli", exact: true });
  const url = await source.getAttribute("href");
  expect(url).toMatch(/^blob:/);
  expect(
    await page.evaluate(async (url) => (await (await fetch(url!)).arrayBuffer()).byteLength, url),
  ).toBeGreaterThan(1000);
  await expect(page.getByRole("button", { name: "Konfirmasi Data", exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await page.goBack();
  expect(errors).toEqual([]);
});
