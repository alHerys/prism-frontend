import { test, expect } from "./helpers/session";
import { FIRE, SYNTHETIC } from "./helpers/synthetic";

test("history figures follow the activity filter and stay readable on short screens", async ({
  page,
}, info) => {
  // The figures sit on the same page as the activity table, without tabs or a sticky aside.
  await page.goto("/riwayat");
  const figures = page.getByRole("region", { name: "Ringkasan riwayat", exact: true });
  await expect(figures).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  const activity = figures.locator(".history-figure").filter({ hasText: "Aktivitas" }).first();
  const before = Number(await activity.locator("strong").innerText());
  expect(before).toBeGreaterThan(1);
  await page.setViewportSize({ width: info.project.use.viewport!.width, height: 320 });
  await figures.scrollIntoViewIfNeeded();
  await expect(activity).toBeInViewport();
  await page.screenshot({
    path: info.outputPath("history-figures-short.png"),
    animations: "disabled",
  });
  await page
    .getByRole("textbox", { name: "Cari aktivitas", exact: true })
    .fill("Estimasi Pengecatan");
  await expect(activity.locator("strong")).toHaveText("1");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
});

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
});

test("simplified sidebar and dashboard retain real continuation links", async ({ page }, info) => {
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Terakhir diperbarui", exact: true });
  await expect(recent).toBeVisible();
  await expect(page.getByRole("region", { name: "Lanjutkan pengadaan", exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator(".dashboard-distribution, .dashboard-procurements")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka riwayat aktivitas" })).toHaveCount(0);
  const narrow = info.project.use.viewport!.width < 1024;
  if (narrow) await page.getByRole("button", { name: "Buka navigasi" }).click();
  const navigation = narrow
    ? page.getByRole("dialog", { name: "Navigasi ruang kerja" })
    : page.locator(".sidebar");
  await expect(navigation.locator(".nav-caption")).toHaveCount(0);
  await expect(navigation.getByText("Regional Kalimantan", { exact: true })).toBeVisible();
  await expect(navigation.locator(".sidebar-foot img")).toHaveCount(0);
  await expect(navigation.getByText("PT Pertamina Patra Niaga", { exact: true })).toBeVisible();
  await expect(navigation.locator(".sidebar-continuation")).toHaveCount(0);
  if (narrow) await page.keyboard.press("Escape");
  else {
    const offset = await navigation.evaluate((element) => {
      const sidebar = element.getBoundingClientRect();
      const logo = element.querySelector(".logo-full")!.getBoundingClientRect();
      return Math.abs(logo.x + logo.width / 2 - sidebar.x - sidebar.width / 2);
    });
    expect(offset).toBeLessThan(2);
    await page.getByRole("button", { name: "Ringkas navigasi" }).click();
    await expect(navigation.locator(".sidebar-continuation")).toHaveCount(0);
    await page.getByRole("button", { name: "Perluas navigasi" }).click();
  }
  // Each recently updated Pengadaan card links to its workspace.
  const continuation = recent.locator(".dashboard-card-link").first();
  const name = await continuation.innerText();
  const destination = (await continuation.getAttribute("href"))!;
  expect(destination).toMatch(/^\/pengadaan\/[^/?]+$/);
  await continuation.click();
  await expect(page).toHaveURL(new RegExp(`${destination}$`));
  await expect(page.getByRole("navigation", { name: "Tahap pengadaan" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
});

test("list sorting, search and arrow selection work with existing procurement data", async ({
  page,
}, info) => {
  await page.goto("/pengadaan");
  await expect(page.getByRole("heading", { name: "Daftar pengadaan", exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Cari pengadaan dan lanjutkan pemeriksaan dari ruang kerja terkait.", {
      exact: true,
    }),
  ).toHaveCount(0);
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const counted = panel.locator(".procurement-list-count");
  await expect(counted).toHaveText(/^\d+ pengadaan$/);
  const total = parseInt(await counted.innerText());
  // The synthetic Pengadaan and the Bank Data OE Pengadaan, all in one list without pages.
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  const rows = panel.locator(".procurement-row");
  await expect(rows).toHaveCount(total);
  await expect(page.locator(".procurement-table")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Selanjutnya", exact: true })).toHaveCount(0);
  const search = panel.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  const searchBounds = await search.boundingBox();
  const panelBounds = await panel.boundingBox();
  expect(searchBounds!.y - panelBounds!.y).toBeLessThan(30);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: info.outputPath("procurement-search-first.png"),
    animations: "disabled",
  });
  const sort = panel.getByRole("group", { name: "Urutkan pengadaan", exact: true });
  await expect(page.getByRole("dialog", { name: "Urutkan pengadaan" })).toHaveCount(0);
  const newest = sort.getByRole("button", { name: "Terbaru", exact: true });
  const byName = sort.getByRole("button", { name: "A–Z", exact: true });
  await expect(newest).toHaveAttribute("aria-pressed", "true");
  await byName.click();
  await expect(byName).toHaveAttribute("aria-pressed", "true");
  await expect(newest).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/urut=nama/);
  const names = await rows.locator("strong").allInnerTexts();
  expect(names).toHaveLength(total);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "id")));
  await newest.click();
  await expect(page).not.toHaveURL(/urut=/);

  // Fungsi and Vendor names are searched; the count follows.
  await search.fill(FIRE.name);
  await expect(rows).toHaveCount(1);
  await expect(counted).toHaveText("1 pengadaan");
  await search.fill("");
  await expect(rows).toHaveCount(total);

  // ↑/↓ in the search move the selection that the preview shows, and keep it in the URL.
  if (info.project.use.viewport!.width >= 1024) {
    const preview = page.getByRole("region", { name: "Pratinjau pengadaan", exact: true });
    await expect(rows.first()).toHaveAttribute("aria-current", "true");
    await search.focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
    const second = await rows.nth(1).locator("strong").innerText();
    await expect(preview.getByRole("heading", { name: second, exact: true })).toBeVisible();
    await expect(page).toHaveURL(/pilih=/);
  }
  const iconOffset = await search.locator("..").evaluate((element) => {
    const box = element.getBoundingClientRect();
    const icon = element.querySelector("svg")!.getBoundingClientRect();
    return Math.abs(box.y + box.height / 2 - icon.y - icon.height / 2);
  });
  expect(iconOffset).toBeLessThan(2);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: info.outputPath("filtered-procurements.png"),
    animations: "disabled",
  });
});

test("Bank and history filters remain functional in their new order", async ({ page }, info) => {
  await page.goto("/bank");
  await expect(page.getByRole("heading", { name: "Dokumen historis", exact: true })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page.goto("/riwayat");
  const historyFilters = page.getByRole("region", { name: "Filter riwayat" });
  await expect(historyFilters).toBeVisible();
  const order = await historyFilters
    .locator("input, select")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")));
  expect(order).toEqual(["Cari aktivitas", "Modul", "Pengadaan", "Dari tanggal", "Sampai tanggal"]);
  const icons = await page
    .locator(".history-event .history-event-icon svg")
    .evaluateAll((elements) => elements.map((element) => element.innerHTML));
  expect(new Set(icons).size).toBeGreaterThanOrEqual(4);
  await expect(page.locator(".history-figures .history-figure")).toHaveCount(6);
  await historyFilters.getByRole("textbox", { name: "Cari aktivitas" }).fill("Estimasi Pengecatan");
  await expect(page.locator(".history-event")).toHaveCount(1);
  await expect(page.locator(".history-figure strong").first()).toHaveText("1");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("filtered-history.png"), animations: "disabled" });
});
