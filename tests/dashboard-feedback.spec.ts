import { test, expect } from "./helpers/session";
import { procurementList, procurementRows } from "./helpers/procurement-list";
import { FIRE, JETTY, SYNTHETIC } from "./helpers/synthetic";
import { fillProcurementKind } from "./helpers/fungsi";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-11T02:00:00Z"));
});
test("requested composition and honest counts fit desktop and breakpoint boundaries", async ({
  page,
}, info) => {
  // The Pengadaan count is the number of Pengadaan the list shows: the synthetic ones and Bank Data OE.
  await page.goto("/pengadaan");
  const listed = procurementRows(procurementList(page));
  await expect(listed.first()).toBeVisible();
  const total = await listed.count();
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  // A greeting replaces the page title; the hero holds the counts, without metric cards.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Selamat (pagi|siang|sore|malam)/,
  );
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toHaveCount(0);
  for (const region of ["Terakhir diperbarui", "Aktivitas", "Dokumen"])
    await expect(page.getByRole("region", { name: region, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lanjutkan pengadaan", exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.locator(".dashboard-metric,.dashboard-review,.sidebar-continuation"),
  ).toHaveCount(0);
  await expect(page.getByText("Pengadaan Selesai", { exact: true })).toHaveCount(0);
  const counts = page.locator(".dashboard-hero-count");
  await expect(counts.locator("dt")).toHaveText(["Pengadaan", "Draft", "Hasil Evaluasi"]);
  await expect(counts.filter({ hasText: "Pengadaan" }).first().locator("dd")).toHaveText(
    String(total),
  );
  // The number must stay readable text, not hidden behind the link's accessible name.
  await expect(counts.locator("dd a")).toHaveCount(0);
  await expect(page.locator(".dashboard-metric-trend,.dashboard-trend-change")).toHaveCount(0);

  await expect(page.getByRole("region", { name: "Aksi cepat", exact: true })).toHaveCount(0);
  // A recently updated Pengadaan ends at its vendors and documents, with nothing below them.
  const cards = page.getByRole("region", { name: "Terakhir diperbarui", exact: true });
  await expect(cards.locator(".dashboard-card")).toHaveCount(3);
  for (const card of await cards.locator(".dashboard-card").all()) {
    await expect(card.getByRole("img", { name: /dokumen terkonfirmasi$/ })).toBeVisible();
    await expect(card.getByRole("list", { name: "Tahap Kerja" })).toHaveCount(0);
  }
  const activity = page.getByRole("region", { name: "Aktivitas", exact: true });
  await expect(activity.locator("li")).toHaveCount(5);
  await expect(activity.locator("time[datetime]")).toHaveCount(5);

  for (const width of [1256, 1538, 1071, 1024, 1023, 985, 640, 639, 390]) {
    await page.setViewportSize({ width, height: 842 });
    const [activityBox, documentsBox] = await Promise.all([
      activity.boundingBox(),
      page.getByRole("region", { name: "Dokumen", exact: true }).boundingBox(),
    ]);
    // Aktivitas comes first: beside Dokumen on wide screens, above it on narrow ones.
    expect(
      activityBox!.x < documentsBox!.x || activityBox!.y + activityBox!.height <= documentsBox!.y,
    ).toBe(true);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    if (width === 1256 || width === 985 || width === 390)
      await page.screenshot({
        path: info.outputPath(`dashboard-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
  }
  await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Navigasi ruang kerja" });
  await expect(drawer.locator(".sidebar-foot a")).toHaveCount(0);
  await drawer.getByRole("link", { name: "Bantuan", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bantuan", exact: true })).toBeVisible();
});

test("adding a real procurement increments the workspace count and preserves drilldowns", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const count = page.locator(".dashboard-hero-count").filter({ hasText: "Pengadaan" }).first();
  await expect(count.locator("dd")).toHaveText(/^\d+$/);
  const before = Number(await count.locator("dd").innerText());
  await page
    .getByRole("region", { name: "Terakhir diperbarui", exact: true })
    .getByRole("link", { name: /Tambah pengadaan/ })
    .click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Pengadaan statistik nyata");
  await fillProcurementKind(page);
  await page.getByRole("button", { name: "Buat pengadaan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await expect(count.locator("dd")).toHaveText(String(before + 1));
  await page
    .getByRole("region", { name: "Aktivitas", exact: true })
    .locator("li")
    .first()
    .getByRole("link")
    .click();
  await expect(
    page.getByRole("heading", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/pengadaan\/[^/?]+$/);
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await count.getByRole("link", { name: "Pengadaan", exact: true }).click();
  await expect(page).toHaveURL(/\/pengadaan$/);
  await expect(
    procurementList(page).getByRole("button", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
});

test("the procurement list keeps its search and sort above compact rows", async ({ page }) => {
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const rows = procurementRows(panel);
  await expect(rows.first()).toBeVisible();
  const sort = panel.getByRole("group", { name: "Urutkan pengadaan", exact: true });
  const search = panel.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  const [sortBox, searchBox, firstRow] = await Promise.all(
    [sort, search, rows.first()].map((locator) => locator.boundingBox()),
  );
  expect(sortBox!.y + sortBox!.height).toBeLessThanOrEqual(firstRow!.y);
  expect(searchBox!.y + searchBox!.height).toBeLessThanOrEqual(firstRow!.y);
  // The sort labels stay on one line.
  for (const button of await sort.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(sortBox!.height);
    expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(true);
  }
  expect(await rows.count()).toBeGreaterThan(SYNTHETIC.length);
  // A row holds the name only, on one or two lines.
  for (const row of await rows.all()) {
    const height = (await row.boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(44);
    expect(height).toBeLessThanOrEqual(64);
  }
  // "Tambah pengadaan" is a secondary action in the title row.
  const add = page.locator("#page-header-actions").getByRole("button", {
    name: "Tambah pengadaan",
    exact: true,
  });
  await expect(add).toBeVisible();
  await expect(add).not.toHaveClass(/primary/);
  await expect(page.getByRole("dialog", { name: "Urutkan pengadaan" })).toHaveCount(0);

  // On a phone the list stays on screen without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
});

test("the procurement list relies on its own search, shows no count and opens whole rows", async ({
  page,
}) => {
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const rows = procurementRows(panel);
  const search = panel.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  // The list shows no "N pengadaan" count.
  await expect(panel.getByText(/\d+ pengadaan$/)).toHaveCount(0);
  // The topbar search is only on Bantuan.
  await expect(page.getByRole("search")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka profil ruang kerja" })).toBeVisible();

  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await page.getByRole("heading", { level: 1, name: "Pengadaan", exact: true }).click();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();

  await expect(rows).toHaveCount(total);
  // Two synthetic Pengadaan are repairs.
  await search.fill("Perbaikan");
  await expect(rows).toHaveCount(2);
  for (const name of [FIRE.name, JETTY.name])
    await expect(rows.filter({ hasText: name })).toBeVisible();
  await search.fill("tidak ada yang cocok");
  await expect(panel.getByText("Pengadaan tidak ditemukan", { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(0);
  await search.fill("");
  await expect(rows).toHaveCount(total);

  // A click selects a row for the preview with one Tab stop for the list; Enter and a
  // double click open the same Pengadaan as the preview's link.
  const row = rows.nth(1);
  const name = await row.innerText();
  await row.click();
  await expect(row).toHaveAttribute("aria-current", "true");
  expect(await rows.evaluateAll((all) => all.filter((r) => r.tabIndex === 0).length)).toBe(1);
  const preview = page.getByRole("region", { name: "Pratinjau pengadaan", exact: true });
  await expect(preview.getByRole("heading", { name, exact: true })).toBeVisible();
  const destination = await preview
    .getByRole("link", { name: "Buka Pengadaan", exact: true })
    .getAttribute("href");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${destination}(\\?|$)`));
  await page.goBack();
  await rows.filter({ hasText: name }).dblclick();
  await expect(page).toHaveURL(new RegExp(`${destination}(\\?|$)`));
});

test("the list controls stay reachable on a phone with 200% text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const rows = procurementRows(panel);
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(SYNTHETIC.length);
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const panelBox = (await panel.boundingBox())!;
  for (const control of [
    panel.getByRole("button", { name: "Terbaru", exact: true }),
    panel.getByRole("button", { name: "A–Z", exact: true }),
    panel.getByRole("button", { name: "Per Fungsi", exact: true }),
    panel.getByRole("textbox", { name: "Cari pengadaan", exact: true }),
    rows.last(),
  ]) {
    await control.scrollIntoViewIfNeeded();
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panelBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
  }
});
