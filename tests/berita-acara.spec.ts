import { test, expect } from "./helpers/session";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { TANK } from "./helpers/synthetic";
import { workStages } from "./helpers/work-stages";

// Berita Acara from the Tahap Kerja of a synthetic Pengadaan with a complete Hasil Evaluasi HEA,
// in the standard runtime. Every request stays on the preview.
test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date("2026-11-02T02:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(baseURL!) || /^(blob:|data:|chrome:|chrome-extension:)/.test(url))
      await route.continue();
    else await route.abort("blockedbyclient");
  });
});

test("Berita Acara downloads the F-03 in Word and is noted in Riwayat Aktivitas", async ({
  page,
}) => {
  await page.goto(`/pengadaan/${TANK.id}`);
  const rail = await workStages(page);
  const pending = page.waitForEvent("download");
  await rail.getByRole("button", { name: /^Berita Acara/ }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe(`Berita Acara - ${TANK.number}.docx`);

  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("REKAPITULASI HASIL EVALUASI DOKUMEN PENAWARAN");
  expect(xml).toContain(TANK.name);
  for (const vendor of Object.values(TANK.vendors)) expect(xml).toContain(vendor.name);
  expect(xml).toContain("(Seri)");
  // The synthetic OE and Rincian Penawaran print their recap chain only on a separate summary
  // sheet, which PRISM does not read: the commercial cells stay empty and the file still comes.
  expect(xml).toContain("Total Pembulatan Harga + K&amp;R");

  await expect(rail.getByRole("button", { name: "Berita Acara Siap diunduh" })).toBeEnabled();
  await rail.getByRole("link", { name: "Riwayat Aktivitas" }).click();
  const activity = page.locator("section", {
    has: page.getByRole("heading", { name: "Riwayat Aktivitas", level: 2 }),
  });
  await expect(activity.getByText("Berita Acara dibuat")).toBeVisible();
});
