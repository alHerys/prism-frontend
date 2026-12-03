import { expect, test } from "./helpers/session";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { PIPELINE, TANK, reviewPath } from "./helpers/synthetic";

const { tanjung } = PIPELINE.vendors;
// Rows of the BOQ sheet: 10 is Bab I, 12 Item Pekerjaan 1.1.1, 14 a Keterangan Pekerjaan, 17 and
// 18 Item 1.2 and 1.2.1, 22 Item 1.3.1 (Material and Jasa), 23 Item 1.3.2, 38 SUBTOTAL BAB I, 260
// Item 4.3.5 whose Jasa is a valid Rp0, 263 TOTAL, then the signature block.
const row = (page: Page, sourceRow: number) =>
  page.getByRole("tree", { name: "Daftar item" }).locator(`[data-source-row="${sourceRow}"]`);
const cell = (page: Page, sourceRow = 22, field = "material") =>
  row(page, sourceRow).locator(`[data-field="${field}"]`).first();
const editorLabel = "Jumlah Harga Material 1.3.1";
const search = (page: Page) => page.getByRole("textbox", { name: "Cari item", exact: true });
const open = async (page: Page) => {
  await page.goto(await reviewPath(page.context(), PIPELINE.id, tanjung.offer, tanjung.id));
  await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
};
async function change(page: Page, value: string) {
  await page.getByLabel(editorLabel, { exact: true }).fill(value);
  await page.keyboard.press("Tab");
}

test("readonly offer shows the uraian tree with Jumlah and subtotals, without signature lines", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await expect(
    page.getByRole("tree", { name: "Daftar item" }).locator("input,textarea"),
  ).toHaveCount(0);
  await expect(page.locator(".work-tree-head")).not.toContainText("Harga Satuan");
  await expect(page.locator(".work-tree-head")).toContainText("Volume");
  await expect(cell(page)).toHaveText("Rp38.488.000");
  await expect(cell(page, 12)).toHaveText("—");
  await expect(cell(page, 260, "services")).toHaveText("-");
  await expect(cell(page, 38)).toHaveText("Rp203.024.000");
  await expect(row(page, 38)).toContainText("SUBTOTAL BAB I");
  await expect(page.getByRole("treeitem").last()).toHaveAccessibleName("TOTAL");
  await expect(row(page, 264)).toHaveCount(0);
  await expect(page.getByRole("treeitem", { name: /^1\.1\.1 / })).toBeVisible();
  if (info.project.name.startsWith("phone")) {
    expect(
      (await page.getByRole("heading", { name: "Rincian Penawaran", exact: true }).boundingBox())!
        .height,
    ).toBeLessThan(40);
    expect((await page.locator(".oe-review-header").boundingBox())!.height).toBeLessThan(220);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("offer-view.png"), fullPage: false });
  const scroll = page.locator(".work-tree-scroll");
  const header = page.locator(".work-tree-head");
  const before = await header.boundingBox();
  await scroll.evaluate((el) => {
    el.scrollTop = 400;
  });
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(before!.y).toBeCloseTo((await header.boundingBox())!.y, 0);
  await search(page).fill("1.2.1");
  await expect(row(page, 17)).toContainText("Mobilisasi dan Demobilisasi");
  await expect(page.getByRole("treeitem", { name: /^1\.2\.1 / })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("keyboard edits retain exact precision and highlight until saved", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await page.getByLabel("Uraian Pekerjaan 1.3.2", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(cell(page, 23).locator("input")).toBeFocused();
  const editor = page.getByLabel(editorLabel, { exact: true });
  await editor.focus();
  await expect(editor).toHaveValue("38488000");
  await editor.fill("999");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveValue("38488000");
  await change(page, "300.000,123456789");
  await expect(page.getByLabel("Jumlah Harga Jasa 1.3.1", { exact: true })).toBeFocused();
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await search(page).fill("tidak ada");
  await search(page).fill("");
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await page.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit Penawaran", exact: true })).toBeVisible();
  await expect(cell(page)).toHaveText("Rp300.000");
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await editor.focus();
  await expect(editor).toHaveValue("300000,123456789");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("invalid edits and all dirty leave choices retain or discard the correct spreadsheet", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await change(page, "-1");
  await search(page).fill("tidak cocok");
  await page.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(page.getByLabel(editorLabel, { exact: true })).toBeFocused();
  await expect(page.getByLabel(editorLabel, { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByLabel(editorLabel, { exact: true }).fill("300.000");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Perubahan belum disimpan", exact: true });
  await dialog.getByRole("button", { name: "Lanjut Mengedit", exact: true }).click();
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Buang Perubahan", exact: true }).click();
  await expect(cell(page)).toHaveText("Rp38.488.000");
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await change(page, "300.000");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(cell(page)).toHaveText("Rp300.000");
});

test("actual upload requires detail choice, confirms only the sheet and preserves source bytes", async ({
  page,
}) => {
  // A Vendor without a Penawaran yet.
  await page.goto(`/pengadaan/${TANK.id}/vendor/${TANK.vendors.sungai.id}`);
  const upload = page.getByLabel("Unggah Rincian Penawaran", { exact: true });
  await upload.setInputFiles({
    name: "invalid.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toContainText("tidak dapat dibaca");
  const zip = await JSZip.loadAsync(await readFile(`public/files/${tanjung.offer}`));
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
  zip.file(
    "xl/worksheets/sheet3.xml",
    (await zip.file("xl/worksheets/sheet2.xml")!.async("string"))
      .replace(/<c r="G22"([^>]*)><v>38488000<\/v>/, '<c r="G22"$1><v>400000</v>')
      .replace(/(<c r="I22"[^>]*><f>[^<]*<\/f>)<v>38488000<\/v>/, "$1<v>400000</v>"),
  );
  await upload.setInputFiles({
    name: "Pilihan Penawaran.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  const choice = page.getByRole("dialog", { name: "Pilih tabel rincian" });
  await expect(choice).toBeVisible();
  await expect(page.getByRole("link", { name: "Buka Rincian Penawaran", exact: true })).toHaveCount(
    0,
  );
  await choice.getByRole("radio", { name: /^Pilihan kedua/ }).click();
  await choice.getByRole("button", { name: "Gunakan tabel Pilihan kedua", exact: true }).click();
  await expect(cell(page)).toHaveText("Rp400.000");
  const url = await page
    .getByRole("link", { name: "Buka berkas asli", exact: true })
    .getAttribute("href");
  expect(url).toMatch(/^blob:/);
  await expect(page.getByRole("button", { name: "Konfirmasi Data", exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Periksa Pasangan Harga", exact: true }),
  ).toHaveCount(0);
});
