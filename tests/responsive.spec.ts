import { test, expect } from "./helpers/session";
import type { BrowserContext } from "@playwright/test";
import { JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";

const { karang } = JETTY.vendors;
const vendorDocumentRoute = `/pengadaan/${JETTY.id}/vendor/${karang.id}`;
/** Every route, with the review routes of the running Pengadaan read from the app. */
async function routes(context: BrowserContext) {
  return [
    "/",
    "/pengadaan",
    `/pengadaan/${JETTY.id}`,
    `/pengadaan/${JETTY.id}?tab=hea`,
    `/pengadaan/${JETTY.id}?tab=harga`,
    `/pengadaan/${PIPELINE.id}?tab=hea`,
    `/pengadaan/${PIPELINE.id}?tab=harga`,
    `/pengadaan/${JETTY.id}?tab=riwayat`,
    vendorDocumentRoute,
    await reviewPath(context, JETTY.id, karang.a5, karang.id),
    await reviewPath(context, JETTY.id, JETTY.oe),
    await reviewPath(context, JETTY.id, karang.offer, karang.id),
    "/pengadaan/missing",
    `/pengadaan/${JETTY.id}/vendor/missing`,
    `/pengadaan/${JETTY.id}/review/missing`,
    "/bank",
    "/bank/kalkulator",
    "/bank/workspace",
    "/bank/workspace/proc-tank",
    "/riwayat",
    "/missing-page",
  ];
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
});
test("every route and tab remains readable without document overflow", async ({
  page,
  context,
}, info) => {
  // Twenty-one full-page captures, three of them reading review routes, outgrow the default timeout.
  test.setTimeout(300_000);
  const errors: string[] = [];
  const list = await routes(context);
  page.on("pageerror", (error) => errors.push(error.message));
  for (const route of list) {
    await page.goto(route);
    if (route === vendorDocumentRoute) {
      await expect(page.getByRole("dialog", { name: "Pilih Dokumen" })).toBeVisible();
    } else {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => innerWidth)).toBe(info.project.use.viewport!.width);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    if (route === "/bank" || route === "/riwayat") {
      const tabs = await page.getByRole("tab").all();
      for (const tab of tabs) {
        await tab.click();
        await expect(tab).toHaveAttribute("aria-selected", "true");
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          .toBe(true);
      }
    }
    await page.screenshot({
      path: info.outputPath(`route-${list.indexOf(route)}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
  expect(errors).toEqual([]);
});

test("review editing and dirty-exit protection remain usable above the action bar", async ({
  page,
  context,
}, info) => {
  await page.goto(await reviewPath(context, JETTY.id, karang.a5, karang.id));
  await expect(page.locator(".a5-review-header")).toBeVisible();
  const opener = page.getByRole("button", { name: "Periksa nilai", exact: true });
  if (await opener.count()) await opener.click();
  const input = page.getByLabel("TKDN jasa (%)", { exact: true });
  await input.fill("31");
  await expect(input).toBeFocused();
  await expect
    .poll(() =>
      input.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const action = document.querySelector(".review-action")!.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= action.top;
      }),
    )
    .toBe(true);
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  // The Form A5 is not confirmed yet, so leaving asks to keep it as a draft or discard it.
  const dialog = page.getByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(input).toHaveValue("31");
  await expect(page.getByText("Dikoreksi", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeEnabled();
  const notificationClose = page.getByRole("button", { name: "Tutup pemberitahuan", exact: true });
  if (await notificationClose.count()) await notificationClose.click();
  await input.focus();
  await page.evaluate(() => document.fonts.ready);
  // A viewport capture represents the fixed footer accurately; full-page capture
  // would place it at an artificial position in the long source/editor document.
  await page.screenshot({
    path: info.outputPath("review-correction.png"),
    animations: "disabled",
    mask: [page.locator("iframe")],
  });
});
test("navigation, search and creation dialog preserve focus at breakpoint boundaries", async ({
  page,
}, info) => {
  await page.goto("/");
  if (info.project.use.viewport!.width < 1024) {
    const trigger = page.getByRole("button", { name: "Buka navigasi", exact: true });
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Navigasi ruang kerja" });
    await expect(drawer).toBeVisible();
    for (let index = 0; index < 8; index++) {
      await page.keyboard.press("Tab");
      expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await drawer.getByRole("link", { name: "Bank Data OE", exact: true }).click();
    await expect(page).toHaveURL(/\/bank$/);
    await expect(drawer).toHaveCount(0);
  } else {
    await expect(page.locator(".sidebar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Buka navigasi" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ringkas navigasi" }).click();
    await expect(page.getByRole("button", { name: "Perluas navigasi" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  }
  // The topbar search is only on Bantuan; "/" focuses the page's own search instead.
  await page.goto("/pengadaan");
  await expect(page.getByRole("search")).toHaveCount(0);
  const search = page.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  await expect(search).toBeVisible();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await page.keyboard.type("Dermaga");
  await expect(page).toHaveURL(/\/pengadaan\?cari=Dermaga$/);
  // Per Fungsi works at every width: the group folds without sideways scrolling.
  const list = page.getByRole("region", { name: "Daftar pengadaan", exact: true });
  await list.getByRole("button", { name: "Per Fungsi", exact: true }).click();
  await expect(page).toHaveURL(/urut=fungsi/);
  const group = list.getByRole("button", { name: /^Sepinggan Group 1 pengadaan$/ });
  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(list.getByRole("listitem")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.getByRole("button", { name: "Tambah pengadaan", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tambah pengadaan", exact: true });
  await expect(dialog).toBeVisible();
  const bounds = await dialog.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(info.project.use.viewport!.width);
  for (let index = 0; index < 7; index++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tambah pengadaan", exact: true })).toBeFocused();
});

test("the Tahap Kerja of Detail Pengadaan open from a drawer below 1024 px", async ({
  page,
}, info) => {
  await page.goto(`/pengadaan/${JETTY.id}`);
  await expect(page.getByRole("heading", { name: "Dokumen", level: 2 })).toBeVisible();
  const column = page.getByRole("navigation", { name: "Tahap Kerja" });
  if (info.project.use.viewport!.width >= 1024) {
    await expect(column).toBeVisible();
    await expect(page.getByRole("button", { name: /^Tahap:/ })).toHaveCount(0);
    // A side panel against the left edge, as tall as the page below the header.
    const panel = (await column.locator("..").boundingBox())!;
    expect(panel.x).toBe(0);
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(Math.round(panel.y + panel.height)).toBe(pageHeight);
    // The OE row lights up its card for a moment and leaves the page where it is.
    await page.evaluate(() => scrollTo(0, 120));
    const scrolled = await page.evaluate(() => scrollY);
    await column.getByRole("link", { name: /^OE / }).click();
    const lit = page.locator("[data-highlight]");
    await expect(lit).toHaveCount(1);
    await expect(lit.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
    await expect(lit).toHaveCount(0, { timeout: 4000 });
    return;
  }
  await expect(column).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "Tahap: Dokumen", exact: true });
  await trigger.click();
  const drawer = page.getByRole("dialog", { name: "Tahap Kerja" });
  await expect(drawer.getByRole("link", { name: /^Dokumen/ })).toBeFocused();
  const bounds = await drawer.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(info.project.use.viewport!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press("Tab");
    expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole("link", { name: /^HEA/ }).click();
  await expect(page).toHaveURL(/\?tab=hea$/);
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "HEA", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tahap: HEA", exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
