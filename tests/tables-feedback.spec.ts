import { test, expect } from "@playwright/test";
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
  await page.goto("/riwayat");
  await page.getByRole("tab", { name: "Statistik Aktivitas", exact: true }).click();
  await exercise(page, page.getByRole("table", { name: "Rincian harian", exact: true }));
  await page.goto("/bank");
  await page.getByRole("button", { name: "Tambah dokumen historis", exact: true }).click();
  await page
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Historis-2024.xlsx"));
  await expect(
    page.getByRole("heading", { name: "Review dokumen historis", exact: true }),
  ).toBeVisible();
  await exercise(page, page.getByRole("table", { name: "Harga dokumen historis", exact: true }));
  expect(errors).toEqual([]);
});
test("references are automatic without a manual selection table", async ({ page }) => {
  await page.goto("/bank");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByText(/referensi dengan satuan m² digunakan otomatis/)).toBeVisible();
});
