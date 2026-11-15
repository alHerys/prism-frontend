import { test, expect } from "@playwright/test";
import { FIRE, JETTY, SYNTHETIC } from "./helpers/synthetic";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-11T02:00:00Z"));
});
test("requested composition and honest metric states fit desktop and breakpoint boundaries", async ({
  page,
}, info) => {
  // The active count is the number of Pengadaan the list shows: the synthetic ones and Bank Data OE.
  await page.goto("/pengadaan");
  const listed = page.locator(".procurement-list-count");
  await expect(listed).toHaveText(/^\d+ pengadaan$/);
  const total = parseInt(await listed.innerText());
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Lanjutkan pengadaan", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".dashboard-review,.sidebar-continuation")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka riwayat", exact: true })).toHaveCount(0);
  await expect(page.locator(".dashboard-metric")).toHaveCount(3);
  await expect(page.getByText("Pengadaan Selesai", { exact: true })).toHaveCount(0);
  const metric = page.locator(".dashboard-metric").filter({ hasText: "Pengadaan aktif" });
  await expect(metric.locator("dd")).toHaveText(String(total));
  await expect(page.locator(".dashboard-metric dt")).toHaveText([
    "Pengadaan aktif",
    "Perlu ditinjau",
    "Evaluasi tersimpan",
  ]);
  // Summary cards hold only a label and a number, on the pale brand tint without a line.
  await expect(page.locator(".dashboard-metric p, .dashboard-metric svg")).toHaveCount(0);
  for (const card of await page.locator(".dashboard-metric").all()) {
    await expect(card).toHaveCSS("background-color", "rgb(207, 219, 238)");
    await expect(card).toHaveCSS("background-image", "none");
    await expect(card).toHaveCSS("border-top-width", "0px");
    await expect(card).toHaveCSS("box-shadow", "none");
    await expect(card.locator("dd")).toHaveCSS("font-size", "24px");
    // The number must stay readable text, not hidden behind the link's accessible name.
    await expect(card.locator("dd a")).toHaveCount(0);
  }
  // Every other card is white with a thin line and no shadow.
  for (const panel of [page.locator(".dashboard-activity"), page.locator(".dashboard-continue")]) {
    await expect(panel).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(panel).toHaveCSS("border-top-width", "1px");
    await expect(panel).toHaveCSS("box-shadow", "none");
    await expect(panel).toHaveCSS("border-top-left-radius", "8px");
  }
  await expect(page.locator(".dashboard-metric-trend,.dashboard-trend-change")).toHaveCount(0);
  await expect(page.locator(".dashboard-grid > section").first()).toHaveClass(/dashboard-activity/);
  // The one primary action sits in the title row, and each procurement names its stage.
  await expect(page.locator("#page-header-actions > a.btn.primary")).toHaveText("Tambah pengadaan");
  await expect(page.locator(".dashboard-continue .btn.primary")).toHaveCount(0);
  await expect(page.locator(".dashboard-continue a[href$='baru=1']")).toHaveCount(0);
  const continueRows = page.locator(".dashboard-procurement-list li");
  await expect(continueRows).toHaveCount(3);
  for (const row of await continueRows.all()) {
    await expect(row.locator(".dashboard-procurement-stage")).toHaveText(
      /^Tahap: (Identitas & vendor|Evaluasi)$/,
    );
  }
  await expect(page.locator(".dashboard-activity li")).toHaveCount(4);
  await expect(page.locator(".dashboard-activity time[datetime]")).toHaveCount(4);
  const icons = await page
    .locator(".dashboard-activity-icon svg")
    .evaluateAll((elements) => elements.map((e) => e.innerHTML));
  // The newest activity is the running Pengadaan's uploads: one kind of event, so one icon. The
  // history page checks that different kinds of event get different icons.
  await expect(page.locator(".dashboard-activity li a")).toHaveText(
    Array.from({ length: 4 }, () => /selesai dibaca$/),
  );
  expect(icons).toHaveLength(4);
  expect(new Set(icons).size).toBe(1);
  for (const width of [1256, 1538, 1071, 1024, 1023, 985, 640, 639, 390]) {
    await page.setViewportSize({ width, height: 842 });
    const activity = await page.locator(".dashboard-activity").boundingBox();
    const continueCard = await page.locator(".dashboard-continue").boundingBox();
    if (width >= 640) expect(activity!.x).toBeLessThan(continueCard!.x);
    else expect(activity!.y).toBeLessThan(continueCard!.y);
    const cards = await page.locator(".dashboard-metric").evaluateAll((elements) =>
      elements.map((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width };
      }),
    );
    expect(Math.abs(cards[0].width - cards[2].width)).toBeLessThan(1);
    if (width >= 640) {
      expect(cards[0].y).toBe(cards[2].y);
      expect(cards[0].x).toBeLessThan(cards[2].x);
    } else {
      expect(cards[0].x).toBe(cards[2].x);
      expect(cards[0].y).toBeLessThan(cards[2].y);
    }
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
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  const metric = page.locator(".dashboard-metric").filter({ hasText: "Pengadaan aktif" });
  await expect(metric.locator("dd")).toHaveText(/^\d+$/);
  const before = Number(await metric.locator("dd").innerText());
  await page
    .locator("#page-header-actions")
    .getByRole("link", { name: "Tambah pengadaan", exact: true })
    .click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Pengadaan statistik nyata");
  await page.getByLabel("Nomor pengadaan", { exact: true }).fill("STAT-2026-001");
  await page.getByLabel("Fungsi / unit kerja", { exact: true }).fill("Maintenance");
  await page.getByRole("button", { name: "Buat pengadaan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await expect(metric.locator("dd")).toHaveText(String(before + 1));
  await page.locator(".dashboard-activity li").first().getByRole("link").click();
  await expect(
    page.getByRole("heading", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?tab=hea$/);
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await metric.getByRole("link", { name: "Lihat pengadaan aktif", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Pengadaan statistik nyata", exact: true }),
  ).toBeVisible();
});

test("the procurement list keeps its filter above the table with compact rows", async ({
  page,
}) => {
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const table = panel.getByRole("table");
  const trigger = panel.getByRole("button", { name: "Urutkan pengadaan", exact: true });
  await expect(table.getByRole("button", { name: "Urutkan pengadaan" })).toHaveCount(0);
  const search = panel.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  const [triggerBox, searchBox, tableBox] = await Promise.all(
    [trigger, search, table].map((locator) => locator.boundingBox()),
  );
  expect(triggerBox!.y + triggerBox!.height).toBeLessThanOrEqual(tableBox!.y);
  expect(searchBox!.y + searchBox!.height).toBeLessThanOrEqual(tableBox!.y);
  const rows = table.locator("tbody tr");
  const total = parseInt(await panel.locator(".procurement-list-count").innerText());
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  await expect(rows).toHaveCount(Math.min(total, 10));
  for (const row of await rows.all()) {
    const height = (await row.boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(44);
    expect(height).toBeLessThanOrEqual(50);
  }
  await expect(panel).toHaveCSS("box-shadow", "none");
  await expect(panel).toHaveCSS("border-top-left-radius", "8px");
  await expect(search).toHaveCSS("border-top-left-radius", "4px");

  await trigger.click();
  const menu = page.getByRole("dialog", { name: "Urutkan pengadaan", exact: true });
  await expect(menu.getByRole("radio", { name: "Perlu ditinjau", exact: true })).toHaveCount(0);
  await menu.getByRole("radio", { name: "Jumlah vendor", exact: true }).check();
  await expect(menu.getByRole("radio", { name: "Jumlah vendor", exact: true })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  // On a phone every column stays on screen without sideways scrolling inside the table.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      table.evaluate((element) => {
        const wrap = element.parentElement!;
        return wrap.scrollWidth <= wrap.clientWidth;
      }),
    )
    .toBe(true);
});

test("the procurement list relies on its table search, counts honestly and opens whole rows", async ({
  page,
}) => {
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  const table = panel.getByRole("table");
  const search = panel.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  const count = panel.locator(".procurement-list-count");
  await expect(count).toHaveText(/^\d+ pengadaan$/);
  const total = parseInt(await count.innerText());
  // The synthetic Pengadaan and the Bank Data OE Pengadaan, on the first page of ten.
  expect(total).toBeGreaterThan(SYNTHETIC.length);
  const shown = Math.min(total, 10);
  await expect(table.locator("tbody tr")).toHaveCount(shown);
  await expect(page.getByRole("search")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka profil ruang kerja" })).toBeVisible();

  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await page.getByRole("heading", { level: 1, name: "Pengadaan", exact: true }).click();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();

  await expect(count).toHaveText(`${total} pengadaan`);
  // Two synthetic Pengadaan are repairs.
  await search.fill("Perbaikan");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(count).toHaveText("2 pengadaan");
  for (const name of [FIRE.name, JETTY.name])
    await expect(table.getByRole("link", { name, exact: true })).toBeVisible();
  await search.fill("tidak ada yang cocok");
  await expect(panel.getByText("Pengadaan tidak ditemukan", { exact: true })).toBeVisible();
  await expect(count).toHaveCount(0);
  await expect(panel.getByText(/\d+ pengadaan$/)).toHaveCount(0);
  await search.fill("");
  await expect(table.locator("tbody tr")).toHaveCount(shown);

  // A click anywhere on the row and Enter on its link reach the same page, with no new Tab stop.
  const row = table.locator("tbody tr").first();
  const destination = await row.getByRole("link").first().getAttribute("href");
  await expect(row.locator("a, button, [tabindex]")).toHaveCount(2);
  const vendorCell = (await row.locator("td").nth(1).boundingBox())!;
  await page.mouse.click(vendorCell.x + vendorCell.width / 2, vendorCell.y + vendorCell.height / 2);
  await expect(page).toHaveURL(new RegExp(`${destination}(\\?|$)`));
  await page.goBack();
  await row.getByRole("link").first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${destination}(\\?|$)`));
});

test("the pagination row wraps so the next page stays reachable on a phone with 200% text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/pengadaan");
  const panel = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  await expect(panel.getByRole("table").locator("tbody tr").first()).toBeVisible();
  const total = parseInt(await panel.locator(".procurement-list-count").innerText());
  await expect(panel.getByRole("table").locator("tbody tr")).toHaveCount(Math.min(total, 10));
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const next = panel.getByRole("button", { name: "Selanjutnya", exact: true });
  await next.scrollIntoViewIfNeeded();
  const [nextBox, panelBox] = await Promise.all([next.boundingBox(), panel.boundingBox()]);
  expect(nextBox!.x).toBeGreaterThanOrEqual(panelBox!.x);
  expect(nextBox!.x + nextBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
});
