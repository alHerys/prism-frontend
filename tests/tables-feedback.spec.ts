import { test, expect } from "./helpers/session";
import type { Locator, Page } from "@playwright/test";
import path from "node:path";
import { JETTY } from "./helpers/synthetic";
const vendorDocumentRoute = `/pengadaan/${JETTY.id}/vendor/${JETTY.vendors.karang.id}`;
async function exercise(page: Page, table: Locator) {
  const body = await table.locator("tbody").innerText();
  const buttons = table.locator("th .table-sort");
  for (const button of await buttons.all()) {
    await button.click();
    await expect(button.locator("..").locator("..")).toHaveAttribute("aria-sort", "ascending");
    await button.click();
    await expect(button.locator("..").locator("..")).toHaveAttribute("aria-sort", "descending");
  }
  const trigger = table.getByRole("button", { name: /^Filter dan urutkan/ });
  await trigger.click();
  const menu = page.getByRole("dialog", { name: /^Filter dan urutkan/ });
  await expect(menu).toBeVisible();
  const bounds = await menu.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  const fields = menu.locator("fieldset");
  if ((await fields.count()) > 2) {
    await fields.nth(2).getByRole("radio").last().check();
    expect(await table.locator("tbody tr").count()).toBeGreaterThan(0);
    await menu.getByRole("button", { name: "Reset tabel", exact: true }).click();
  }
  await menu.getByLabel("Cari di tabel").fill("nonexistent-prism-row");
  await expect(table.getByText("Tidak ada baris sesuai filter.")).toBeVisible();
  await menu.getByRole("button", { name: "Reset tabel", exact: true }).click();
  await expect(table.locator("tbody")).toHaveText(body.replace(/\s+/g, " ").trim(), {
    useInnerText: true,
  });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-11T02:00:00Z"));
});
test("all production table surfaces expose working sorting and bounded filter menus", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(vendorDocumentRoute);
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.goto(`/pengadaan/${JETTY.id}?tab=ringkasan`);
  await page.getByRole("button", { name: "Tabel", exact: true }).click();
  const vendors = page.getByRole("table", { name: "vendor", exact: true });
  await expect(vendors).toBeVisible();
  await exercise(page, vendors);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: info.outputPath("vendor-table.png"),
    fullPage: true,
    animations: "disabled",
  });
  // Riwayat has no daily table any more: its activity table is filtered by the controls and
  // chips above it, and each chip removes its own filter.
  await page.goto("/riwayat");
  const activity = page.getByRole("table", { name: "Aktivitas", exact: true });
  await expect(activity.locator("tbody tr").first()).toBeVisible();
  const rows = await activity.locator("tbody tr").count();
  expect(rows).toBeGreaterThan(0);
  await page.getByRole("combobox", { name: "Modul", exact: true }).selectOption("BANK");
  const chip = page.getByRole("button", { name: /^Hapus filter / });
  await expect(chip).toHaveCount(1);
  for (const module of await activity.locator("tbody tr td:last-child").allInnerTexts())
    expect(module.trim()).toBe("Bank Data OE");
  await chip.click();
  await expect(chip).toHaveCount(0);
  await expect(activity.locator("tbody tr")).toHaveCount(rows);
  await page.goto("/bank");
  await page.getByRole("button", { name: "Tambah OE Historis", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Tambah OE Historis", exact: true })
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Perbaikan-Dermaga.xlsx"));
  await expect(
    page.getByRole("heading", { name: "Review dokumen historis", exact: true }),
  ).toBeVisible();
  await exercise(page, page.getByRole("table", { name: "Harga dokumen historis", exact: true }));
  expect(errors).toEqual([]);
});
test("references are automatic without a manual selection table", async ({ page }) => {
  await page.goto("/bank/kalkulator");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  // The Kalkulator OE picks its acuan itself and lists the ones it used.
  await page.getByLabel("Uraian pekerjaan", { exact: true }).fill("Pengecatan tangki");
  await page.getByRole("combobox", { name: "Satuan", exact: true }).click();
  await page.getByRole("option", { name: "m²", exact: true }).click();
  await page.getByLabel("Kuantitas", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Hitung estimasi", exact: true }).click();
  const used = page.getByRole("table", { name: "Acuan harga", exact: true });
  await expect(used.getByRole("row")).toHaveCount(4);
  await expect(used.getByRole("checkbox")).toHaveCount(0);
});
