import { expect, test } from "./helpers/session";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { PIPELINE, TANK, reviewPath } from "./helpers/synthetic";

const { tanjung } = PIPELINE.vendors;
// Rows of the BOQ sheet: 10 is Bab I, 12 Item Pekerjaan 1.1.1, 14 a Keterangan Pekerjaan, 17 and
// 18 Item 1.2 and 1.2.1, 22 Item 1.3.1 (Material and Jasa), 38 SUBTOTAL BAB I, 260 Item 4.3.5 whose
// Jasa is a valid Rp0, 263 TOTAL, then the signature block.
const cell = (page: Page, row = 22, field = "material") =>
  page.locator(`.oe-spreadsheet [data-source-row="${row}"] [data-field="${field}"]`);
const editorLabel = "Jumlah Harga Material 1.3.1";
const open = async (page: Page) => {
  await page.goto(await reviewPath(page.context(), PIPELINE.id, tanjung.offer, tanjung.id));
  await expect(page.getByRole("treegrid")).toBeVisible();
};
async function change(page: Page, value: string) {
  await cell(page).dblclick();
  await page.getByLabel(editorLabel, { exact: true }).fill(value);
  await page.keyboard.press("Tab");
}

test("readonly offer uses source styling, merged headers, child markers and header-only sticky scrolling", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await expect(page.getByRole("treegrid").locator("input,textarea,.oe-expand")).toHaveCount(0);
  await expect(
    page.getByRole("columnheader", { name: "Uraian Pekerjaan", exact: true }),
  ).toHaveAttribute("colspan", "2");
  await expect(page.getByRole("treegrid")).not.toContainText("Harga Satuan");
  await expect(page.getByRole("treegrid")).not.toContainText("Volume");
  await expect(cell(page)).toHaveText("38.488.000");
  await expect(cell(page, 12)).toHaveText("");
  await expect(cell(page, 260, "services")).toHaveText("-");
  await expect(cell(page, 22, "services")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(cell(page, 38, "description")).toHaveCSS("text-align", "center");
  await expect(cell(page, 38, "description")).toHaveCSS("background-color", "rgb(255, 255, 0)");
  await expect(cell(page, 263, "material")).toHaveCSS("background-color", "rgb(255, 255, 0)");
  await expect(cell(page, 10, "description")).toHaveCSS("background-color", "rgb(217, 217, 217)");
  await expect(page.locator('[data-source-row="14"] .oe-marker')).toHaveText("-");
  await expect(page.locator('[data-source-row="12"] .oe-no')).toHaveText("1.1.1");
  await expect(page.locator('[data-source-row="264"]')).toHaveClass(/oe-row-empty/);
  await expect(page.locator(".oe-spreadsheet tbody tr")).toHaveCount(264);
  if (info.project.name.startsWith("phone")) {
    expect(
      (await page.getByRole("heading", { name: "Rincian Penawaran", exact: true }).boundingBox())!
        .height,
    ).toBeLessThan(40);
    expect((await page.locator(".oe-review-header").boundingBox())!.height).toBeLessThan(220);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("offer-view.png"), fullPage: false });
  const scroll = page.locator(".oe-table-scroll");
  if (info.project.name.startsWith("desktop"))
    await scroll.evaluate((el) => {
      el.style.maxWidth = "860px";
    });
  const header = page.getByRole("columnheader", { name: "Uraian Pekerjaan", exact: true });
  const before = await header.boundingBox();
  await scroll.evaluate((el) => {
    el.scrollTop = 200;
    el.scrollLeft = 120;
  });
  const offset = await scroll.evaluate((el) => el.scrollLeft);
  const after = await header.boundingBox();
  expect(offset).toBeGreaterThan(0);
  expect(before!.x - after!.x).toBeCloseTo(offset, 0);
  expect(before!.y).toBeCloseTo(after!.y, 0);
  await expect(cell(page, 22, "description")).not.toHaveCSS("position", "sticky");
  await page.getByLabel("Cari nomor atau uraian pekerjaan").fill("1.2.1");
  await expect(cell(page, 17, "description")).toContainText("Mobilisasi dan Demobilisasi");
  await expect(page.locator('[data-source-row="18"] .oe-no')).toHaveText("1.2.1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("keyboard edits retain exact precision and highlight after save", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await cell(page, 23, "description").focus();
  await page.keyboard.press("Tab");
  await expect(cell(page, 23)).toBeFocused();
  await cell(page).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel(editorLabel, { exact: true }).fill("999");
  await page.keyboard.press("Escape");
  await expect(cell(page)).toHaveText("38.488.000");
  await change(page, "300.000,123456789");
  await expect(cell(page, 22, "services")).toBeFocused();
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await page.getByLabel("Cari nomor atau uraian pekerjaan").fill("tidak ada");
  await page.getByRole("button", { name: "Hapus pencarian Penawaran", exact: true }).click();
  await expect(cell(page)).toHaveAttribute("data-changed", "true");
  await page.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit Penawaran", exact: true })).toBeVisible();
  await expect(cell(page, 38)).toHaveText("203.024.000");
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await cell(page).dblclick();
  await expect(page.getByLabel(editorLabel, { exact: true })).toHaveValue("300000,123456789");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
});

test("invalid edits and all dirty leave choices retain or discard the correct spreadsheet", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await change(page, "-1");
  await page.getByLabel("Cari nomor atau uraian pekerjaan").fill("tidak cocok");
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
  await expect(cell(page)).toHaveText("38.488.000");
  await page.getByRole("button", { name: "Edit Penawaran", exact: true }).click();
  await change(page, "300.000");
  await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Simpan Perubahan", exact: true }).click();
  await expect(cell(page)).toHaveText("300.000");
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
  await expect(page.getByLabel("Pilih tabel detail dari Pilihan Penawaran.xlsx")).toBeVisible();
  await expect(page.getByRole("link", { name: "Buka Rincian Penawaran", exact: true })).toHaveCount(
    0,
  );
  await page
    .getByLabel("Pilih tabel detail dari Pilihan Penawaran.xlsx")
    .selectOption("Pilihan kedua");
  await page.getByRole("button", { name: "Gunakan Tabel", exact: true }).click();
  await expect(cell(page)).toHaveText("400.000");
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
