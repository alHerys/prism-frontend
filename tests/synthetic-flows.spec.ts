import { test, expect } from "./helpers/session";
import { procurementRows } from "./helpers/procurement-list";
import type { Locator, Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { selectPriceVendor } from "./helpers/price-vendor";
import { leaderboardWhatIf } from "./helpers/work-stages";
import { FIRE, GENSET, JETTY, PIPELINE, SYNTHETIC, TANK } from "./helpers/synthetic";

// The synthetic Pengadaan in the standard runtime: list, HEA with Seri, What-if and Harga Timpang
// per Bab. Every test starts from a fresh in-memory session.
test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date("2026-11-02T02:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(baseURL!) || /^(blob:|data:|chrome:|chrome-extension:)/.test(url))
      await route.continue();
    else await route.abort("blockedbyclient");
  });
});

const fitsWidth = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);

test("the Pengadaan list shows the synthetic Pengadaan and finds them by Fungsi and Vendor", async ({
  page,
}) => {
  await page.goto("/pengadaan");
  const list = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const rows = procurementRows(list);
  const row = (name: string) => list.getByRole("button", { name, exact: true });
  const preview = page.getByRole("region", { name: "Pratinjau pengadaan", exact: true });
  const vendors = { [PIPELINE.id]: 4, [TANK.id]: 3, [GENSET.id]: 2, [FIRE.id]: 6, [JETTY.id]: 2 };
  // A row names the Pengadaan alone; its number and Vendor count are in the preview.
  for (const procurement of SYNTHETIC) {
    await expect(row(procurement.name)).toHaveText(procurement.name);
    await row(procurement.name).click();
    await expect(preview.getByRole("heading", { level: 2 })).toHaveText(procurement.name);
    await expect(preview).toContainText(procurement.number);
    await expect(
      preview.getByRole("heading", { level: 3, name: `Vendor ${vendors[procurement.id]}` }),
    ).toBeVisible();
  }
  await fitsWidth(page);

  const search = list.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  // Fungsi and Vendor names are part of the search.
  await search.fill("Sepinggan");
  await expect(rows).toHaveCount(1);
  await expect(row(JETTY.name)).toBeVisible();
  await search.fill("Sigap Rimbawan");
  await expect(rows).toHaveCount(1);
  await expect(row(FIRE.name)).toBeVisible();
  await search.fill("");

  // A–Z sorts the list by name.
  await list.getByRole("button", { name: "A–Z", exact: true }).click();
  await expect(page).toHaveURL(/urut=nama/);
  const names = await rows.allInnerTexts();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "id")));

  // Per Fungsi groups the list under fold buttons; a folded group hides its Pengadaan only.
  await list.getByRole("button", { name: "Per Fungsi", exact: true }).click();
  await expect(page).toHaveURL(/urut=fungsi/);
  const sepinggan = list.getByRole("button", { name: /^Sepinggan Group \d+ pengadaan$/ });
  await expect(sepinggan).toHaveAttribute("aria-expanded", "true");
  await expect(
    list.getByRole("list", { name: "Sepinggan Group", exact: true }).getByRole("button"),
  ).toHaveText([JETTY.name]);
  await expect(rows).toHaveCount(names.length);
  await sepinggan.click();
  await expect(sepinggan).toHaveAttribute("aria-expanded", "false");
  await expect(row(JETTY.name)).toHaveCount(0);
  await expect(rows).toHaveCount(names.length - 1);
  await fitsWidth(page);
  await sepinggan.click();
  await expect(row(JETTY.name)).toBeVisible();

  // The long Vendor names are whole in the preview's Peringkat Vendor and in the Vendor tiles.
  await row(FIRE.name).click();
  const ranking = preview.getByRole("list", { name: "Peringkat Vendor", exact: true });
  await expect(ranking.getByRole("listitem")).toHaveCount(vendors[FIRE.id]);
  await expect(ranking.getByText(FIRE.longVendor, { exact: true })).toBeVisible();
  const cut = await ranking
    .getByText(FIRE.longVendor, { exact: true })
    .evaluate((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1);
  expect(cut).toBe(false);
  await fitsWidth(page);
  await preview.getByRole("link", { name: "Buka Pengadaan", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: FIRE.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: FIRE.longVendor, exact: true })).toBeVisible();
  await fitsWidth(page);

  // The running Pengadaan has nothing to simulate yet; the four with Hasil Evaluasi do.
  await page.goto("/what-if");
  const whatIf = page.getByRole("region", { name: "Daftar What-if" });
  for (const procurement of [PIPELINE, TANK, GENSET, FIRE])
    await expect(
      whatIf.getByRole("link", { name: `Buka What-if ${procurement.name}`, exact: true }),
    ).toBeVisible();
  const running = whatIf.getByRole("article").filter({ hasText: JETTY.name });
  await expect(running).toContainText("Belum ada Hasil Evaluasi HEA");
  await expect(running.getByRole("link", { name: `Buka What-if ${JETTY.name}` })).toHaveCount(0);
});

test("HEA ranks two Vendors Seri and shows the Vendor below the TKDN Barang threshold", async ({
  page,
}) => {
  await page.goto(`/pengadaan/${TANK.id}?tab=hea`);
  await expect(page.getByLabel("Preferensi barang (%)")).toHaveValue("10");
  await expect(page.getByLabel("Preferensi jasa (%)")).toHaveValue("5");
  const board = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
  const rows = board.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  const { sungai, kayu, bukit } = TANK.vendors;
  const vendorRow = (name: string) => board.getByRole("row").filter({ hasText: name });
  // Equal HPB + HPJ + KNB and no Preferensi: the same HEA, both at peringkat 1.
  for (const name of [sungai.name, kayu.name]) {
    await expect(vendorRow(name).locator(".result-rank")).toHaveText("1 · Seri");
    await expect(vendorRow(name).locator("td.numeric")).toHaveAttribute("title", "5735000000");
  }
  await expect(vendorRow(bukit.name).locator(".result-rank")).toHaveText("3");
  await expect(vendorRow(bukit.name).getByRole("link", { name: bukit.a5 })).toBeVisible();
  await fitsWidth(page);

  // The source link opens the Form A5 with its reviewed TKDN Barang of 24,9%.
  await vendorRow(sungai.name).getByRole("link", { name: sungai.a5 }).click();
  await expect(page).toHaveURL(/\/review\/doc-/);
  await expect(page.getByLabel("TKDN barang (%)")).toHaveValue("24,9");
});

test("What-if starts at zero change, cannot pass a Seri, and gives Preferensi at the TKDN threshold", async ({
  page,
}) => {
  const { sungai, kayu, bukit } = TANK.vendors;
  await page.goto(`/pengadaan/${TANK.id}?tab=hea`);
  await leaderboardWhatIf(page).click();
  await expect(page).toHaveURL(new RegExp(`/what-if/${TANK.id}\\?dari=pengadaan$`));
  const summary = page.getByRole("region", { name: "Ringkasan Vendor terpilih" });
  const ranking = page.getByRole("region", { name: "Peringkat Vendor" });
  const [startOrder, simulatedOrder] = [0, 1].map((n) =>
    ranking.getByRole("list").nth(n).getByRole("listitem"),
  );
  const pickVendor = async (vendor: string) => {
    await page.getByRole("button", { name: "Pilih Vendor", exact: true }).click();
    await page.getByRole("option", { name: vendor, exact: true }).click();
    await expect(page.getByRole("table", { name: `Form A5 ${vendor}` })).toBeVisible();
  };

  // Titik Awal: the simulation equals the Hasil Evaluasi, Seri included.
  await expect(summary).toContainText("Tidak ada");
  await expect(startOrder).toHaveCount(3);
  await expect(simulatedOrder).toHaveCount(3);
  for (const order of [startOrder, simulatedOrder]) {
    await expect(order.filter({ hasText: sungai.name })).toContainText("Seri");
    await expect(order.filter({ hasText: kayu.name })).toContainText("Seri");
    await expect(order.filter({ hasText: bukit.name })).not.toContainText("Seri");
  }
  await fitsWidth(page);

  // Harga Target: the third Vendor cannot be alone at peringkat 2 between two Seri Vendors.
  await pickVendor(bukit.name);
  const target = page.getByRole("region", { name: "Harga Target" });
  await target.getByRole("combobox", { name: "Peringkat tujuan" }).click();
  await page.getByRole("option", { name: "2", exact: true }).click();
  await expect(target.getByText("Tidak tercapai", { exact: true })).toBeVisible();
  await target.getByRole("combobox", { name: "Peringkat tujuan" }).click();
  await page.getByRole("option", { name: "1", exact: true }).click();
  await expect(target.getByRole("button", { name: "Terapkan", exact: true })).toBeVisible();

  // TKDN Barang 24,90% has no Preferensi. Biaya Dalam Negeri Rp3.200.000 higher lifts it to
  // exactly 25% (600.800.000 of 2.403.200.000), which earns Preferensi Barang and breaks the Seri.
  await pickVendor(sungai.name);
  const tkdn = page.getByRole("region", { name: "TKDN barang", exact: true });
  await expect(tkdn).toContainText("24,90%");
  await expect(tkdn).toContainText("< 25%");
  const material = page
    .getByRole("table", { name: `Form A5 ${sungai.name}` })
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "Bahan Baku / Material Langsung", exact: true }),
    })
    .first()
    .locator("td.what-if-cell")
    .first();
  await expect(material).toHaveText("412.600.000");
  await material.getByRole("button").click();
  await page.getByRole("textbox", { name: /^Nilai baru/ }).fill("415800000");
  await expect(tkdn).toContainText("25,00%");
  await expect(tkdn).toContainText("Preferensi barang didapat");
  // 2.403.200.000 ÷ (1 + 25% × 10%) + 3.150.000.000 + 185.000.000, rounded for display. Sungai
  // Lebar keeps peringkat 1, now alone, so the Peringkat does not change.
  await expect(summary).toContainText("Rp5.679.585.366");
  await expect(simulatedOrder.first()).toContainText(sungai.name);
  await expect(simulatedOrder.first()).not.toContainText("Seri");
  await expect(simulatedOrder.filter({ hasText: kayu.name })).not.toContainText("Seri");
  await expect(startOrder.filter({ hasText: sungai.name })).toContainText("Seri");
  await fitsWidth(page);
});

/** The row of one Item Pekerjaan in the Harga Timpang tree, found by its number. */
async function priceItem(page: Page, number: string) {
  const tree = page.getByRole("region", { name: "Rincian item Harga Timpang" });
  await tree.getByRole("textbox", { name: "Cari item" }).fill(number);
  const item = tree.locator(".price-tree-row").filter({
    has: page.locator(".price-tree-number", { hasText: new RegExp(`^${number}$`) }),
  });
  await expect(item).toHaveCount(1);
  return item;
}
const part = (item: Locator, label: "Material" | "Jasa") =>
  item.locator(`.price-tree-cell[data-label="${label}"]`);

test("Harga Timpang shows each Penawaran per Bab, with the 110% boundary and a valid Rp0", async ({
  page,
}, info) => {
  const { tanjung, selat } = PIPELINE.vendors;
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=harga`);
  await selectPriceVendor(page, tanjung.name);
  await expect(page.getByText(`Penawaran: ${tanjung.offer}`, { exact: true })).toBeVisible();

  // Bab I–IV, each with its own count; together they are the whole Penawaran.
  const tree = page.getByRole("region", { name: "Rincian item Harga Timpang" });
  const babs = tree.locator(".price-tree-list > li > .price-tree-row");
  await expect(babs).toHaveCount(4);
  await expect(tree.getByRole("treeitem", { level: 1 })).toHaveCount(4);
  const titles = [
    "PEKERJAAN PERSIAPAN",
    "PEKERJAAN PEMBONGKARAN DAN PEKERJAAN TANAH",
    "PEKERJAAN MEKANIKAL PERPIPAAN",
    "PEKERJAAN PENGUJIAN, PENGECATAN, DAN PENYELESAIAN",
  ];
  let items = 0,
    timpang = 0;
  for (const [index, numeral] of ["I", "II", "III", "IV"].entries()) {
    const bab = babs.nth(index);
    await expect(bab).toContainText(numeral);
    await expect(bab).toContainText(titles[index]);
    const summary = await bab.locator(".price-tree-summary").innerText();
    const [, count, flagged] = summary.match(/^(\d+) item · (\d+) timpang$/)!;
    items += Number(count);
    timpang += Number(flagged);
  }
  const overview = page.locator(".price-workflow");
  await expect(overview).toContainText(`${items} item terklasifikasi`);
  await expect(overview).toContainText(`${timpang} item`);
  await fitsWidth(page);

  // The gate valve Material at exactly 110% of OE is Tidak timpang; Rp0 Jasa is valid.
  let valve = await priceItem(page, "3.2.10");
  await expect(part(valve, "Material").locator(".price-tree-status")).toHaveText("Tidak timpang");
  await expect(part(valve, "Material").locator(".price-tree-percent")).toContainText("110");
  const training = await priceItem(page, "4.3.5");
  await expect(part(training, "Jasa").locator(".price-tree-status")).toHaveText("Tidak timpang");
  await expect(part(training, "Jasa").locator(".price-tree-percent")).toHaveText("0%");

  // Rp1.000 above 110% from another Vendor is Timpang.
  await selectPriceVendor(page, selat.name);
  await expect(page.getByText(`Penawaran: ${selat.offer}`, { exact: true })).toBeVisible();
  valve = await priceItem(page, "3.2.10");
  await expect(part(valve, "Material").locator(".price-tree-status")).toHaveText("Timpang");

  // The workbook keeps Bab, Volume and Jumlah Harga of the selected Penawaran.
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  const file = info.outputPath("price.xlsx");
  await (await pending).saveAs(file);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.getWorksheet("Rekap File Harga Timpang")!;
  const text = JSON.stringify(sheet.getSheetValues());
  expect(text).toContain(selat.name);
  for (const title of titles) expect(text).toContain(title);
});

// TKDN typed in What-if and its PDF, at the two laptop widths the Evaluator uses.
for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
])
  test.describe(`What-if TKDN and Ekspor PDF ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    test("a typed TKDN Jasa highlights the figures it moved and exports to a PDF", async ({
      page,
    }, info) => {
      test.skip(
        info.project.name !== "desktop-1366",
        "The viewport is set here, not by the project.",
      );
      await page.goto(`/what-if/${PIPELINE.id}`);
      const exportPdf = page.getByRole("button", { name: "Ekspor PDF", exact: true });
      await expect(exportPdf).toBeDisabled();
      const row = (name: RegExp) => page.getByRole("row", { name }).locator("td.what-if-cell");
      const moved = (name: RegExp) => row(name).and(page.locator(".is-tkdn-moved"));

      // Biaya Total tetap: Biaya Dalam Negeri and Biaya Luar Negeri of the jasa move, not the price.
      const card = page.getByRole("button", { name: "Ubah TKDN jasa", exact: true });
      await card.click();
      await page.getByRole("textbox", { name: "TKDN Jasa baru", exact: true }).fill("95");
      const adjust = (name: string) => page.getByRole("radio", { name, exact: true });
      await expect(adjust("Biaya Total tetap")).toHaveAttribute("aria-checked", "true");
      await expect(moved(/^Sub jumlah jasa/)).toHaveCount(2);
      await expect(moved(/^Sub jumlah jasa/).first()).toBeInViewport();
      await expect(moved(/^Jumlah Nilai Penawaran/)).toHaveCount(0);
      await expect(moved(/^Sub jumlah barang/)).toHaveCount(0);

      // Biaya Luar Negeri: Biaya Dalam Negeri stays, so Biaya Total and the price move.
      await adjust("Biaya Luar Negeri").click();
      await expect(adjust("Biaya Luar Negeri")).toHaveAttribute("aria-checked", "true");
      await expect(row(/^Sub jumlah jasa/).nth(0)).not.toHaveClass(/is-tkdn-moved/);
      await expect(row(/^Sub jumlah jasa/).nth(2)).toHaveClass(/is-tkdn-moved/);
      await expect(moved(/^Jumlah Nilai Penawaran/)).toHaveCount(1);
      await expect(moved(/^Jumlah Nilai Penawaran/)).toBeInViewport();
      await fitsWidth(page);

      // Ekspor PDF previews the unsaved simulation and downloads it under the Pengadaan number.
      await expect(exportPdf).toBeEnabled();
      await exportPdf.click();
      const dialog = page.getByRole("dialog", { name: "Pratinjau PDF What-if", exact: true });
      await expect(dialog.locator("embed.pdf-preview-frame")).toBeVisible();
      await expect(dialog.locator("embed.pdf-preview-frame")).toHaveAttribute(
        "title",
        "PDF Hasil Simulasi What-if",
      );
      const pending = page.waitForEvent("download");
      await dialog.getByRole("link", { name: "Unduh PDF", exact: true }).click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe(`What-if-${PIPELINE.number}-2026-11-02.pdf`);
      const file = info.outputPath("what-if.pdf");
      await download.saveAs(file);
      const pdf = await PDFDocument.load(await readFile(file));
      expect(pdf.getPageCount()).toBeGreaterThan(0);
      const [{ width, height }] = pdf.getPages().map((p) => p.getSize());
      expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);

      await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Simpan skenario", exact: true }),
      ).toBeEnabled();
    });
  });
