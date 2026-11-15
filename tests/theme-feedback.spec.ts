import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";
const vendorDocumentRoute = `/pengadaan/${JETTY.id}/vendor/${JETTY.vendors.lumut.id}`;
async function ready(page: Page, route: string) {
  await page.goto(route);
  if (route === vendorDocumentRoute) {
    await expect(page.getByRole("dialog", { name: "Pilih Dokumen" })).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}
async function storeOlderPreferences(page: Page, accent: string) {
  await page.evaluate((value) => {
    localStorage.setItem(
      "prism.ui-preferences.v1",
      JSON.stringify({
        version: 1,
        preferences: {
          profile: {
            name: "",
            email: "",
            role: "",
            bio: "",
            timeZone: "Asia/Jakarta",
          },
          accent: value,
          notifications: { procurement: true, evaluation: true, export: true, publication: true },
        },
      }),
    );
  }, accent);
}
function colorTokens(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = style.getPropertyValue(name);
      document.body.append(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    return {
      bright: color("--accent-bright"),
      deep: color("--accent-deep"),
      soft: color("--accent-soft"),
      wash: color("--accent-wash"),
      border: color("--accent-border"),
      summary: color("--prism-color-summary"),
      selected: color("--prism-color-selected"),
      brand: color("--prism-color-brand"),
      ink: color("--prism-color-ink"),
    };
  });
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
});
test("one fixed palette applies and an older saved Forest colour is ignored", async ({
  page,
}, info) => {
  await ready(page, "/pengaturan");
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-workspace-accent");
  await expect(page.getByRole("tab", { name: "Tampilan", exact: true })).toHaveCount(0);
  const tokens = await colorTokens(page);
  await storeOlderPreferences(page, "forest");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(html).not.toHaveAttribute("data-workspace-accent");
  expect(await colorTokens(page)).toEqual(tokens);
  await ready(page, "/");
  if (info.project.use.viewport!.width < 1024)
    await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  const link = page
    .getByRole("navigation", { name: "Navigasi utama", exact: true })
    .getByRole("link", { name: "Pengadaan", exact: true });
  // Compare the actual drawn path with the existing Folder dashboard icon, not a class name.
  expect(await link.locator("svg path").getAttribute("d")).toBe(
    await page.locator(".dashboard-procurement-icon svg path").first().getAttribute("d"),
  );
  await link.click();
  await expect(page).toHaveURL(/\/pengadaan$/);
});
test("every route keeps one palette under any older saved colour with fixed semantic badges", async ({
  page,
  context,
}, info) => {
  const review = await reviewPath(
    context,
    JETTY.id,
    JETTY.vendors.lumut.a5,
    JETTY.vendors.lumut.id,
  );
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let statuses: unknown;
  await ready(page, "/pengaturan");
  const tokens = await colorTokens(page);
  for (const accent of ["ocean", "forest", "plum", "ember"]) {
    await storeOlderPreferences(page, accent);
    await ready(page, "/pengaturan");
    expect(await colorTokens(page)).toEqual(tokens);
    await ready(page, "/");
    const summaryCard = page.locator(".dashboard-metric").first();
    await expect(summaryCard).toHaveCSS("background-image", "none");
    await expect(summaryCard).toHaveCSS("background-color", tokens.summary);
    const noFill = "rgba(0, 0, 0, 0)";
    await expect(page.locator(".dashboard-procurement-icon").first()).toHaveCSS(
      "background-color",
      noFill,
    );
    await expect(page.locator(".dashboard-activity-icon").first()).toHaveCSS(
      "background-color",
      noFill,
    );
    await expect(page.getByRole("link", { name: "Lihat pengadaan aktif", exact: true })).toHaveCSS(
      "color",
      tokens.ink,
    );
    await page.screenshot({
      path: info.outputPath(`${accent}-dashboard.png`),
      fullPage: true,
      animations: "disabled",
    });
    await ready(page, "/pengadaan");
    await expect(page.locator(".procurement-folder")).toHaveCount(0);
    await expect(page.locator(".page-number")).toHaveCSS("background-color", tokens.brand);
    const nextStatuses = await page
      .locator(".badge.success,.badge.warning")
      .evaluateAll((es) =>
        es.map((e) => [
          e.textContent,
          getComputedStyle(e).color,
          getComputedStyle(e).backgroundColor,
        ]),
      );
    if (!statuses) statuses = nextStatuses;
    else expect(nextStatuses).toEqual(statuses);
    await page.locator(".procurement-filter-trigger").click();
    await expect(page.locator(".procurement-filter-trigger")).toHaveCSS(
      "background-color",
      tokens.selected,
    );
    for (const label of await page
      .locator(".procurement-filter-menu label:has(input:checked)")
      .all())
      await expect(label).toHaveCSS("background-color", tokens.selected);
    await page.keyboard.press("Escape");
    for (const route of [
      `/pengadaan/${PIPELINE.id}?tab=hea`,
      `/pengadaan/${PIPELINE.id}?tab=harga`,
      `/pengadaan/${JETTY.id}?tab=riwayat`,
      vendorDocumentRoute,
      review,
      "/bank",
      "/riwayat",
      "/pengaturan",
      "/bantuan",
    ]) {
      await ready(page, route);
      await expect(page.locator("html")).not.toHaveAttribute("data-workspace-accent");
      const tableFilter = page.locator(".data-table-filter-trigger").first();
      if (await tableFilter.count()) {
        await tableFilter.click();
        await expect(tableFilter).toHaveCSS("background-color", tokens.soft);
        await expect(
          page.locator(".data-table-filter-menu label:has(input:checked)").first(),
        ).toHaveCSS("background-color", tokens.soft);
        await page.keyboard.press("Escape");
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
      for (const zone of await page.locator(".upload-card .upload-zone,.bank-dropzone").all())
        await expect(zone).toHaveCSS("border-color", tokens.border);
      if (route === "/bank" || route === "/riwayat") {
        for (const tab of await page.getByRole("tab").all()) {
          await tab.click();
          await expect(tab).toHaveAttribute("aria-selected", "true");
          for (const primary of await page.locator(".bank-overview-primary").all()) {
            expect(await primary.evaluate((e) => getComputedStyle(e).backgroundImage)).toContain(
              tokens.deep,
            );
          }
          await expect
            .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            .toBe(true);
        }
      }
    }
  }
  expect(errors).toEqual([]);
});
