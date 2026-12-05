import { test, expect } from "./helpers/session";
import type { Locator, Page } from "@playwright/test";
import { fillProcurementKind } from "./helpers/fungsi";
import { JETTY } from "./helpers/synthetic";

/** Demo links answered by the local Drive adapter, as listed in the frontend README. */
const folder = (id: string) => `https://drive.google.com/drive/folders/${id}`;
const { karang, lumut } = JETTY.vendors;

// Every request stays on the preview: the local adapter answers Drive links without a backend.
let blocked: string[] = [];
let errors: string[] = [];
test.beforeEach(async ({ page, baseURL }) => {
  blocked = [];
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(baseURL!) && !new URL(url).pathname.startsWith("/api/"))
      await route.continue();
    else if (/^(blob:|data:|chrome:|chrome-extension:)/.test(url)) await route.continue();
    else {
      blocked.push(url);
      await route.abort("blockedbyclient");
    }
  });
});
test.afterEach(() => {
  expect(blocked).toEqual([]);
  expect(errors).toEqual([]);
});

async function newProcurement(page: Page) {
  await page.goto("/pengadaan");
  await page.getByRole("button", { name: "Tambah pengadaan", exact: true }).click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Impor Drive uji");
  await fillProcurementKind(page);
  await page.getByRole("button", { name: "Buat pengadaan", exact: true }).click();
  // A new Pengadaan opens on Drive, with only the link card.
  await expect(page.getByRole("tab", { name: "Link Google Drive", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Tambahkan vendor melalui Form A5" })).toHaveCount(
    0,
  );
  const toastClose = page.getByRole("button", { name: "Tutup pemberitahuan", exact: true });
  if (await toastClose.count()) await toastClose.click();
  return new URL(page.url()).pathname;
}
const openDriveTab = (page: Page) =>
  page.getByRole("tab", { name: "Link Google Drive", exact: true }).click();
const linkCard = (page: Page) =>
  page.getByRole("region", { name: "Link Google Drive", exact: true });
async function checkFolder(card: Locator, link: string) {
  await openDriveTab(card.page());
  await card.getByLabel("Link Google Drive", { exact: true }).fill(link);
  await card.getByRole("button", { name: "Periksa folder", exact: true }).click();
}
/** A document of the open tab on the Drive review page. */
const documentButton = (page: Page, kind: string) =>
  page
    .getByRole("group", { name: "Dokumen", exact: true })
    .getByRole("button")
    .filter({ has: page.getByText(kind, { exact: true }) });
/**
 * Records every text the card's progress shows, since the adapter reads each file in a fraction
 * of a second; the returned function reads them back.
 */
async function watchProgress(card: Locator) {
  const seen = await card.evaluateHandle((element) => {
    const texts: string[] = [];
    new MutationObserver(() => {
      const text = element.querySelector('[role="status"]')?.textContent;
      if (text && texts.at(-1) !== text) texts.push(text);
    }).observe(element, { subtree: true, childList: true, characterData: true });
    return texts;
  });
  return () => seen.jsonValue();
}
/**
 * Chrome's PDF viewer runs apart from the page. Right after the page scrolls, a click can still
 * reach the place where the PDF was, so the target is scrolled into view and painted first.
 */
async function press(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await target
    .page()
    .evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  await target.click();
}
async function noHorizontalScroll(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
}

test("a Folder Pengadaan fills a new Pengadaan, then Periksa lagi takes only what changed", async ({
  page,
}, info) => {
  const procurement = await newProcurement(page);
  const card = linkCard(page);
  const status = card.getByRole("status");

  const popup = page.getByRole("dialog", { name: JETTY.name, exact: true });
  await test.step("paste the link, choose the files, and watch them read", async () => {
    await openDriveTab(page);
    await expect(card.getByRole("button", { name: "Periksa folder", exact: true })).toBeDisabled();
    const progress = await watchProgress(card);
    await checkFolder(card, folder("contoh-periksa-lagi"));
    await expect(status).toHaveText("Memeriksa folder…");
    // The folder is listed first; every spreadsheet and PDF starts chosen.
    await expect(popup.getByText("Pilih berkas yang dibaca", { exact: true })).toBeVisible();
    await expect(popup.getByRole("checkbox", { name: "Semua", exact: true })).toBeChecked();
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("choice.png") });
    await popup.getByRole("button", { name: "Baca 3 berkas", exact: true }).click();
    await expect(popup.getByRole("heading", { name: "Ambil berkas", exact: true })).toBeVisible();
    expect(await progress()).toEqual([
      "Memeriksa folder…",
      "Pilih berkas yang dibaca",
      "Membaca berkas 0 dari 3",
      "Membaca berkas 1 dari 3",
      "Membaca berkas 2 dari 3",
      "Membaca berkas 3 dari 3",
    ]);
  });

  await test.step("the same pop-up shows what the folder holds and takes it", async () => {
    // The panel on the page is gone: the folder is taken from the pop-up.
    await expect(page.getByRole("region", { name: JETTY.name, exact: true })).toHaveCount(0);
    const current = popup.locator("[aria-current=step]");
    await expect(current).toHaveText("Ambil berkas");
    const oe = popup.getByRole("group", { name: "Owner Estimate (OE)", exact: true });
    await expect(oe.getByRole("listitem", { name: "OE: ada" })).toContainText(JETTY.oe);
    const vendor = popup.getByRole("group", { name: karang.name, exact: true });
    await expect(vendor.getByRole("listitem", { name: "Form A5: ada" })).toContainText(karang.a5);
    await expect(vendor.getByRole("listitem", { name: "Rincian Penawaran: ada" })).toContainText(
      karang.offer,
    );
    await expect(popup.getByText(/dokumen kurang$/)).toHaveCount(0);
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("take.png") });
    await popup.getByRole("button", { name: "Ambil 3 berkas", exact: true }).click();
    await expect(popup).toHaveCount(0);
  });

  const heading = page.getByRole("heading", { level: 1, name: JETTY.name, exact: true });
  const done = page.locator(".drive-review-progress");
  const finish = page.getByRole("button", { name: "Selesai", exact: true });
  await test.step("review the OE, then the Vendor's Form A5 and Rincian Penawaran", async () => {
    await expect(heading).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${procurement}/impor-drive/`));
    await expect(done).toHaveText("0 dari 3 selesai");
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(page.getByRole("tab", { name: /^OE/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    await expect(documentButton(page, "OE")).toContainText("Perlu diperiksa");
    // Leaving a document confirms nothing; Konfirmasi does.
    await press(page.getByRole("button", { name: "Konfirmasi", exact: true }));
    // Confirmed, the next document with work left opens.
    await expect(done).toHaveText("1 dari 3 selesai");

    await press(page.getByRole("tab", { name: new RegExp(karang.name) }));
    await expect(done).toHaveText("1 dari 3 selesai");
    await expect(documentButton(page, "Form A5")).toHaveAttribute("aria-pressed", "true");
    await expect(documentButton(page, "Rincian Penawaran")).toContainText("Perlu diperiksa");
    await expect(page.getByLabel("Nama Vendor", { exact: true })).toHaveValue(karang.name);
    // PRISM keeps the PDF it took from the folder, as it keeps an uploaded one.
    const pdf = page.locator("embed.drive-a5-pdf");
    await expect(pdf).toHaveAttribute("type", "application/pdf");
    const source = (await pdf.getAttribute("src"))!;
    expect(source).toMatch(/^blob:/);
    expect(
      await page.evaluate(async (url) => {
        const bytes = await (await fetch(url)).arrayBuffer();
        return new TextDecoder().decode(bytes.slice(0, 5));
      }, source),
    ).toBe("%PDF-");

    // The Rincian Penawaran is confirmed first: it makes the Vendor its Form A5 then joins.
    await press(documentButton(page, "Rincian Penawaran"));
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("review-offer.png") });
    await press(page.getByRole("button", { name: "Konfirmasi", exact: true }));
    await expect(documentButton(page, "Rincian Penawaran")).toContainText("Terkonfirmasi");

    await press(documentButton(page, "Form A5"));
    await press(page.getByRole("button", { name: "Simpan", exact: true }));
    await expect(documentButton(page, "Form A5")).toContainText("Terkonfirmasi");
    await expect(done).toHaveText("3 dari 3 selesai");
    await expect(finish).toHaveClass(/primary/);
    await press(finish);
  });

  await test.step("the card shows the linked folder and the Pengadaan has the documents", async () => {
    await expect(page).toHaveURL(new RegExp(`${procurement}$`));
    await expect(card.getByRole("link", { name: JETTY.name, exact: true })).toHaveAttribute(
      "href",
      folder("contoh-periksa-lagi"),
    );
    await expect(
      card.getByText("Diambil 2 Okt 2026, 09.00 · 3 berkas", { exact: true }),
    ).toBeVisible();
    await expect(card.getByRole("button", { name: "Periksa lagi", exact: true })).toBeEnabled();
    await expect(card.getByRole("button", { name: "Ganti link", exact: true })).toBeEnabled();
    await page.getByRole("tab", { name: "Unggah manual", exact: true }).click();
    await expect(page.locator(".owner-estimate-document")).toContainText(JETTY.oe);
    const vendor = page.locator(".procurement-vendor-card");
    await expect(vendor).toHaveCount(1);
    await expect(vendor).toContainText(karang.name);
    await expect(vendor.getByRole("link", { name: "Form A5: buka dokumen" })).toBeVisible();
    await expect(
      vendor.getByRole("link", { name: "Rincian Penawaran: buka dokumen" }),
    ).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("linked.png"), fullPage: true });
    await openDriveTab(page);
  });

  await test.step("Periksa lagi chooses only the new and changed files", async () => {
    await card.getByRole("button", { name: "Periksa lagi", exact: true }).click();
    await expect(popup.getByText("Baru", { exact: true })).toHaveCount(2);
    await expect(popup.getByText("Berubah", { exact: true })).toHaveCount(1);
    await expect(popup.getByText("Sudah dibaca", { exact: true })).toHaveCount(2);
    await expect(popup.getByText("Jenis berkas tidak dibaca", { exact: true })).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("recheck-choice.png") });
    await popup.getByRole("button", { name: "Baca 3 berkas", exact: true }).click();
    await expect(
      popup.getByText("3 berkas sudah diambil sebelumnya", { exact: true }),
    ).toBeVisible();
    await expect(popup.getByText("Baru", { exact: true })).toHaveCount(2);
    await expect(popup.getByText("Berubah", { exact: true })).toHaveCount(1);
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("recheck-take.png") });
    await popup.getByRole("button", { name: "Ambil 2 berkas", exact: true }).click();
    await expect(heading).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(1);
    await expect(page.getByRole("tab", { name: new RegExp(lumut.name) })).toBeVisible();
  });

  await test.step("one review batch at a time: Lanjutkan review replaces Periksa lagi", async () => {
    await press(finish);
    const leaving = page.getByRole("dialog", { name: "2 dokumen belum dikonfirmasi" });
    await expect(leaving).toBeVisible();
    await press(leaving.getByRole("button", { name: "Simpan sebagai draf", exact: true }));
    await expect(card.getByRole("button", { name: "Periksa lagi", exact: true })).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Ganti link", exact: true })).toBeDisabled();
    await card.getByRole("button", { name: "Lanjutkan review", exact: true }).click();
    await expect(heading).toBeVisible();
    await press(page.getByRole("button", { name: "Simpan", exact: true }));
    await expect(documentButton(page, "Form A5")).toContainText("Terkonfirmasi");
    // Simpan semua confirms the Rincian Penawaran left.
    await press(finish);
    const rest = page.getByRole("dialog", { name: "1 dokumen belum dikonfirmasi" });
    await press(rest.getByRole("button", { name: "Simpan semua", exact: true }));
    await expect(
      card.getByText("Diambil 2 Okt 2026, 09.00 · 5 berkas", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".procurement-vendor-card")).toHaveCount(2);
  });

  await test.step("nothing new or changed", async () => {
    await card.getByRole("button", { name: "Periksa lagi", exact: true }).click();
    await expect(popup.getByRole("button", { name: "Baca 0 berkas", exact: true })).toBeDisabled();
    await popup.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(page.getByRole("region", { name: JETTY.name, exact: true })).toHaveCount(0);
    await expect(
      card.getByText("Diambil 2 Okt 2026, 09.00 · 5 berkas", { exact: true }),
    ).toBeVisible();
  });
});

test("the card explains a wrong link, a folder that cannot be opened and a busy Drive", async ({
  page,
}, info) => {
  await page.goto(`/pengadaan/${JETTY.id}?tab=ringkasan`);
  await openDriveTab(page);
  const card = linkCard(page);
  const field = card.getByLabel("Link Google Drive", { exact: true });
  const alert = card.getByRole("alert");

  await test.step("a link that is not a Drive link", async () => {
    await checkFolder(card, "https://bit.ly/folder-pengadaan");
    await expect(alert).toHaveText("Tempel link folder dari Google Drive.");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveValue("https://bit.ly/folder-pengadaan");
    await field.fill("https://bit.ly/folder-pengadaa");
    await expect(alert).toHaveCount(0);
  });

  await test.step("a folder that cannot be opened", async () => {
    await checkFolder(card, folder("contoh-tidak-bisa-dibuka"));
    await expect(alert).toContainText(
      "Folder tidak bisa dibuka. Pastikan akses folder “Siapa saja yang memiliki link”.",
    );
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("not-accessible.png") });
    await alert.getByRole("button", { name: "Coba lagi", exact: true }).click();
    await expect(card.getByRole("status")).toHaveText("Memeriksa folder…");
    await expect(alert).toContainText("Folder tidak bisa dibuka.");
  });

  await test.step("Google Drive is busy", async () => {
    await checkFolder(card, folder("contoh-sibuk"));
    await expect(alert).toContainText("Google Drive sedang sibuk. Coba lagi beberapa menit lagi.");
    await expect(alert.getByRole("button", { name: "Coba lagi", exact: true })).toBeVisible();
    await expect(field).not.toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveValue(folder("contoh-sibuk"));
    await noHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath("drive-busy.png") });
  });

  await test.step("Batal stops a check without an error", async () => {
    await checkFolder(card, folder("contoh-lengkap"));
    await card.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(card.getByRole("status")).toHaveCount(0);
    await expect(alert).toHaveCount(0);
    await expect(field).toHaveValue(folder("contoh-lengkap"));
    await expect(card.getByRole("button", { name: "Periksa folder", exact: true })).toBeEnabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
