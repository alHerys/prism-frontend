import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
});

test("spreadsheet profiles preserve view, edit and unsaved dialog", async ({ page }) => {
  for (const profile of ["oe", "offer"] as const) {
    if (profile === "oe") {
      await page.goto("/pengadaan/proc-showcase?tab=ringkasan");
      await page
        .locator(".owner-estimate-document")
        .getByRole("link", { name: "Lihat", exact: true })
        .click();
    } else {
      await page.goto("/pengadaan/proc-showcase/review/doc-28");
    }
    await expect(page.getByRole("treegrid")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${profile}-view.png`);
    await page
      .getByRole("button", { name: profile === "oe" ? "Edit OE" : "Edit Penawaran", exact: true })
      .click();
    const row = profile === "oe" ? 14 : 13;
    await page.locator(`[data-source-row="${row}"] [data-field="material"]`).dblclick();
    const input = page.getByLabel("Jumlah Harga Material 1.2", { exact: true });
    await input.fill("300.000,123456789");
    await input.press("Tab");
    await expect(page).toHaveScreenshot(`${profile}-edit.png`);
    await page.getByRole("button", { name: "Keluar Mode Edit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Perubahan belum disimpan" });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveScreenshot(`${profile}-unsaved.png`);
    await dialog.getByRole("button", { name: "Buang Perubahan", exact: true }).click();
  }
});

test("workspace dashboard and document picker", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Lanjutkan pengadaan", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("dashboard.png", { fullPage: true });
  await page.goto("/pengadaan/proc-showcase?tab=ringkasan");
  await page
    .getByRole("link", { name: "PT Nusa Teknik Mandiri · Buka dokumen", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Pilih Dokumen", exact: true })).toBeVisible();
  // The frozen phone baseline includes hover on the first document card.
  // Make pointer state explicit after the modal settles instead of depending on
  // where the opening click lands during its animation.
  if (page.viewportSize()!.width < 640) {
    await page.getByRole("link", { name: "Buka Form A5", exact: true }).hover();
  }
  await expect(page).toHaveScreenshot("vendor-documents.png");
});
