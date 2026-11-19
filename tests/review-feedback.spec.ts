import { test, expect } from "./helpers/session";
import { JETTY, reviewPath } from "./helpers/synthetic";

test("simplified review and vendor headers fit all layout boundaries with readable icon returns", async ({
  page,
  context,
}, info) => {
  // Nine widths of four to six page loads each.
  test.slow();
  // An unreviewed Form A5 and Penawaran of the running Pengadaan, and its Vendor's documents.
  const { lumut } = JETTY.vendors;
  const routes = {
    vendor: `/pengadaan/${JETTY.id}/vendor/${lumut.id}`,
    "review-a5": await reviewPath(context, JETTY.id, lumut.a5, lumut.id),
    "review-offer": await reviewPath(context, JETTY.id, lumut.offer, lumut.id),
  };
  await page.clock.setFixedTime(new Date("2026-10-11T02:00:00Z"));
  for (const width of [390, 639, 640, 1023, 1024, 1090, 1199, 1200, 1521]) {
    await page.setViewportSize({ width, height: 842 });
    for (const [route, url] of Object.entries(routes)) {
      await page.goto(url);
      const back = route.startsWith("review")
        ? page.locator(".review-back")
        : page.getByRole("button", { name: "Tutup dokumen vendor", exact: true });
      await expect(back).toBeVisible();
      if (route.startsWith("review")) {
        await expect(back).toHaveText("");
        await expect(back).toHaveAccessibleName(/Kembali/);
        expect((await back.boundingBox())!.width).toBe(48);
      } else await expect(page.getByRole("dialog")).toBeVisible();
      if (route.startsWith("review")) {
        await expect(
          page.getByRole("button", { name: "Simpan perubahan", exact: true }),
        ).toHaveCount(0);
        await expect(page.getByText(/Nilai awal:/)).toHaveCount(0);
        await expect(
          page.locator(".review-source .evidence,.review-save-state,.review-document-identity p"),
        ).toHaveCount(0);
        await expect(page.getByText("Periksa pasangan", { exact: true })).toHaveCount(0);
        if (route === "review-a5") {
          await expect(page.locator(".review-source")).toBeVisible();
          const openValues = page.getByRole("button", { name: "Periksa nilai", exact: true });
          if (await openValues.count()) await openValues.click();
          await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeVisible();
        } else {
          await expect(page.getByRole("button", { name: /^Edit / })).toBeVisible();
          await expect(
            page.getByRole("button", { name: "Konfirmasi Data", exact: true }),
          ).toHaveCount(0);
        }
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
      await page.evaluate(() => document.fonts.ready);
      if (width === 390 || width === 1521)
        await page.screenshot({
          path: info.outputPath(`${route}-${width}.png`),
          fullPage: true,
          animations: "disabled",
          mask: [page.locator("iframe")],
        });
      if (route === "review-a5" && width === 390) {
        await page.screenshot({
          path: info.outputPath("review-editor-390.png"),
          animations: "disabled",
        });
      }
      if (route === "vendor") {
        await back.click();
        await expect(page).toHaveURL(/\?tab=ringkasan$/);
      }
    }
    if (width === 390 || width === 1521) {
      await page.goto("/pengadaan/proc-tank");
      await expect(page.locator(".stage-vendors .vendor-collection-heading p")).toHaveText(
        "Tambahkan vendor dan periksa dokumennya sebelum evaluasi.",
      );
      const trigger = page.getByRole("button", { name: "Tambah vendor", exact: true });
      await trigger.click();
      await page
        .getByRole("button", { name: "Isi nama vendor secara manual", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Tambah vendor", exact: true });
      await expect(dialog.locator(":scope > p")).toHaveCount(0);
      await expect(dialog).not.toHaveAttribute("aria-describedby");
      await expect(page.getByLabel("Nama badan usaha")).toBeFocused();
      await page.screenshot({
        path: info.outputPath(`vendor-dialog-${width}.png`),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
    await page.goto(`/pengadaan/${JETTY.id}?tab=dokumen`);
    await expect(page).toHaveURL(/\?tab=ringkasan$/);
    const overview = page.locator(".procurement-summary-layout");
    await expect(overview.locator("> section").first()).toContainText("Owner Estimate (OE)");
    await expect(
      overview
        .locator("> section")
        .first()
        .locator(".upload-document-options,.panel-header .badge"),
    ).toHaveCount(0);
    const owner = await overview.locator("> section").first().boundingBox();
    const vendors = await overview.locator("> section").nth(1).boundingBox();
    if (width >= 1024) expect(owner!.x).toBeLessThan(vendors!.x);
    else expect(owner!.y).toBeLessThan(vendors!.y);
    if (width === 390 || width === 1521)
      await page.screenshot({
        path: info.outputPath(`documents-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
  }
});
