import { test, expect, openInApp } from "./helpers/session";
import type { Locator, Page } from "@playwright/test";
import path from "node:path";
import { pickFungsi } from "./helpers/fungsi";

/** The sample Drive folder of OE Historis, as listed in the frontend README. */
const SAMPLE_FOLDER = "https://drive.google.com/drive/folders/contoh-oe-historis";
/** Pengecatan Tangki Penyimpanan: a synthetic Pengadaan without an OE. */
const TANK = { id: "proc-tank", name: "Pengecatan Tangki Penyimpanan", number: "PRC-2026-002" };

// Every request stays on the preview: the mock adapters answer without a backend.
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

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
const tools = (page: Page) => page.getByRole("navigation", { name: "Alat Bank Data OE" });
const table = (page: Page) => page.getByRole("table", { name: "Rincian estimasi" });
const footer = (page: Page) => page.getByRole("contentinfo");

/** The row of the Rincian estimasi with this number. */
function row(page: Page, number: string) {
  return table(page)
    .getByRole("row")
    .filter({ has: page.locator(".oew-num").getByText(number, { exact: true }) });
}

/** The jumlah Material, Jasa and Total a row of the Rincian estimasi shows. */
async function amounts(page: Page, number: string) {
  return (await row(page, number).getByRole("cell").allInnerTexts())
    .slice(3)
    .map((text) => text.replace(/\s+/g, " ").trim());
}

/** Types a new row straight into the table and saves it with Enter. */
async function typeRow(page: Page, description: string, quantity?: string, unit?: string) {
  await page.getByRole("textbox", { name: /^(Uraian pekerjaan|Nama kelompok)$/ }).fill(description);
  if (quantity) await page.getByRole("textbox", { name: "Kuantitas", exact: true }).fill(quantity);
  if (unit) await page.getByRole("combobox", { name: "Satuan", exact: true }).fill(unit);
  await page.keyboard.press("Enter");
}

/** Hovers a row so "+ Item pekerjaan" shows below it, as with the mouse, then adds an Item. */
async function addItem(
  page: Page,
  after: string,
  description: string,
  quantity: string,
  unit: string,
) {
  await row(page, after).hover();
  const where = /^[IVXLC]+$/.test(after) ? "di awal" : "setelah";
  await button(page, `Item pekerjaan ${where} ${after}`).click();
  await typeRow(page, description, quantity, unit);
}

/** Fills the Kalkulator OE and presses Hitung estimasi. */
async function estimate(page: Page, uraian: string, unit: string, quantity: string) {
  await page.getByLabel("Uraian pekerjaan").fill(uraian);
  await page.getByRole("combobox", { name: "Satuan", exact: true }).click();
  await page.getByRole("option", { name: unit, exact: true }).click();
  await page.getByLabel("Kuantitas", { exact: true }).fill(quantity);
  await button(page, "Hitung estimasi").click();
}

const result = (page: Page) => page.getByRole("region", { name: "Hasil estimasi" });
const references = (page: Page) => page.getByRole("table", { name: "Acuan harga" });

/** The Volume of the first acuan in the Acuan harga. */
const firstVolume = (page: Page) =>
  references(page).getByRole("row").nth(1).getByRole("cell").nth(2);

/** Every column of an Acuan harga table, up to Total, shows without scrolling it sideways. */
async function noTableSideScroll(table: Locator) {
  await expect
    .poll(() =>
      table.evaluate((t) => {
        const box = t.closest(".table-scroll")!;
        return box.scrollWidth <= box.clientWidth;
      }),
    )
    .toBe(true);
}

async function noSideScroll(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
}

test("an OE made in OE Workspace becomes the OE Pengadaan and an acuan of the Kalkulator OE", async ({
  page,
}, info) => {
  await page.goto("/bank");
  await expect(tools(page).getByRole("link", { name: /OE Workspace/ })).toContainText(
    "0 Draft · 0 Selesai",
  );
  await tools(page)
    .getByRole("link", { name: /OE Workspace/ })
    .click();
  await expect(page).toHaveURL(/\/bank\/workspace$/);

  // Pilih Pengadaan: find it by number, then open it.
  const list = page.getByRole("list", { name: "Pengadaan", exact: true });
  await page.getByRole("textbox", { name: "Cari Pengadaan" }).fill(TANK.number);
  await expect(list.getByRole("heading")).toHaveText([TANK.name]);
  await expect(list).toContainText("Belum ada");
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("pilih-pengadaan.png"), fullPage: true });
  await list.getByRole("link", { name: `Buat OE ${TANK.name}` }).click();
  await expect(page).toHaveURL(`/bank/workspace/${TANK.id}`);
  await expect(page.getByRole("heading", { name: "OE Workspace" })).toBeVisible();
  await expect(button(page, "Selesaikan OE")).toBeDisabled();

  // Varian B: the first Kelompok makes the Draft, Items are typed below it on hover.
  await button(page, "Tambah kelompok").click();
  await typeRow(page, "PEKERJAAN PERSIAPAN");
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
  await addItem(page, "I", "Pengecatan tangki", "10", "m²");
  await addItem(page, "1.1", "Pembongkaran pos jaga lama", "1", "Ls");
  await expect(table(page).locator(".oew-num")).toHaveText(["I", "1.1", "1.2"]);

  // Bantuan Estimasi prices the Item with acuan; the other waits for a typed harga.
  await expect.poll(() => amounts(page, "1.1")).toEqual(["Rp630.000", "Rp314.000", "Rp944.000"]);
  expect(await amounts(page, "1.2")).toEqual(["–", "–", "Belum dihitung"]);
  await expect(footer(page)).toContainText("1 dari 2 item dihitung");
  await expect(button(page, "Selesaikan OE")).toBeDisabled();

  await button(page, "Buka harga 1.2").click();
  const prices = page.getByRole("region", { name: "Harga satuan 1.2" });
  await expect(
    page.getByRole("region", { name: "Acuan harga 1.2" }).getByText("Tidak ada acuan harga"),
  ).toBeVisible();
  await prices.getByRole("textbox", { name: "Jasa / Ls" }).fill("4.500.000");
  await expect(prices.getByText("Diketik", { exact: true })).toBeVisible();
  await expect(footer(page)).toContainText("2 dari 2 item dihitung");
  await expect(footer(page)).toContainText("Rp5.444.000");
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("oe-workspace-draft.png"), fullPage: true });

  // Selesaikan OE puts it in as the confirmed OE Pengadaan; the Workspace only reads now.
  await button(page, "Selesaikan OE").click();
  const confirm = page.getByRole("dialog", { name: "Selesaikan OE?" });
  await expect(confirm).toContainText(
    "OE yang selesai menjadi OE Pengadaan dan tidak dapat diubah lagi.",
  );
  await button(confirm, "Selesaikan OE").click();
  await expect(page.getByText("OE selesai dan menjadi OE Pengadaan.")).toBeVisible();
  await expect(footer(page)).toContainText("Total OE Rp5.444.000");
  await expect(button(page, "Selesaikan OE")).toHaveCount(0);
  await expect(button(page, "Tambah kelompok")).toHaveCount(0);
  await expect(button(page, "Ekspor Excel")).toBeEnabled();

  // The OE shows in Detail Pengadaan. The team's data lives in the tab, so open it as a link.
  await openInApp(page, `/pengadaan/${TANK.id}`);
  await expect(page.getByText(`OE-${TANK.number}.xlsx`).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Susun di OE Workspace" })).toHaveCount(0);

  // Bank Data OE counts it as Selesai, and the Kalkulator OE finds its Item as an acuan.
  await openInApp(page, "/bank");
  await expect(tools(page).getByRole("link", { name: /OE Workspace/ })).toContainText(
    "0 Draft · 1 Selesai",
  );
  await tools(page)
    .getByRole("link", { name: /Kalkulator OE/ })
    .click();
  // The Satuan list holds the Satuan Standar "ls"; the acuan keeps the "Ls" its OE was typed with.
  await estimate(page, "pembongkaran pos jaga", "ls", "2");
  await expect(references(page).getByRole("row")).toHaveCount(2);
  await expect(references(page)).toContainText(`OE-${TANK.number}.xlsx`);
  await expect(references(page)).toContainText("2026");
  await expect(references(page).getByRole("row").nth(1)).toContainText("PEKERJAAN PERSIAPAN");
  await expect(firstVolume(page)).toHaveText("1 Ls");
  await expect(result(page).locator("strong", { hasText: "Rp9.000.000" })).toBeVisible();
  await expect(result(page)).toContainText("2 ls × Rp4.500.000 / ls");
  await expect(result(page).getByText("1 acuan", { exact: true })).toBeVisible();
});

test("OE Historis from an upload and from the sample Drive folder become acuan once published", async ({
  page,
}, info) => {
  await page.goto("/bank");
  const library = page.getByRole("region", { name: "Dokumen historis" });
  const count = (label: string) => library.locator("dt", { hasText: label }).locator("+ dd");
  await expect(count("Dipublikasikan")).toHaveText("11");
  const calculator = tools(page).getByRole("link", { name: /Kalkulator OE/ });
  await expect(calculator).toContainText("1008 Referensi Historis");

  // Upload: the file becomes a Draft, completed with Fungsi and periode, then published.
  await button(page, "Tambah OE Historis").click();
  const dialog = page.getByRole("dialog", { name: "Tambah OE Historis" });
  await dialog
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Perbaikan-Dermaga.xlsx"));
  await expect(page.getByRole("heading", { name: "Review dokumen historis" })).toBeVisible();
  await expect(button(page, "Publikasikan")).toBeDisabled();
  await pickFungsi(page);
  await page.getByLabel("Periode").fill("2022");
  await button(page, "Simpan metadata").click();
  await button(page, "Konfirmasi").click();
  await button(page, "Publikasikan").click();
  await expect(page.getByText("Dokumen telah ditambahkan ke Bank Data OE.")).toBeVisible();
  await expect(count("Dipublikasikan")).toHaveText("12");

  // The same file again is already in Bank Data OE.
  await button(page, "Tambah OE Historis").click();
  await dialog
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Perbaikan-Dermaga.xlsx"));
  await expect(dialog.getByRole("alert")).toHaveText("Sudah ada di Bank Data OE.");

  // Drive: the sample folder holds one new OE; 2024–2026 are Sudah ada, one file is not used.
  const drive = dialog.getByRole("group", { name: "Link Google Drive" });
  await drive.getByRole("textbox", { name: "Link Google Drive" }).fill(SAMPLE_FOLDER);
  await button(drive, "Periksa folder").click();
  const preview = drive.getByRole("region", { name: "Arsip OE Historis" });
  await expect(preview).toContainText("5 berkas · 4 OE", { timeout: 15_000 });
  const oes = preview.getByRole("list", { name: "OE" }).getByRole("listitem");
  await expect(oes).toHaveCount(4);
  await expect(oes.filter({ hasText: "Sudah ada" })).toHaveCount(3);
  await button(preview, "Tidak dipakai (1)").click();
  await expect(preview.getByText("Notulen rapat.docx")).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("drive-oe-historis.png"), fullPage: true });
  await button(preview, "Ambil 1 berkas").click();
  await expect(page.getByText("1 Draft OE Historis ditambahkan.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(dialog).toHaveCount(0);

  // The Draft carries the Fungsi its kop names; only the periode is left to fill.
  const drafts = library.getByRole("list", { name: "Draft" });
  await button(drafts, "Lanjutkan OE Historis 2023.xlsx").click();
  await expect(page.getByRole("heading", { name: "Review dokumen historis" })).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Fungsi", exact: true })).toHaveText(
    "Supply & Distribution Kalimantan",
  );
  await page.getByLabel("Periode").fill("2023");
  await button(page, "Simpan metadata").click();
  await button(page, "Konfirmasi").click();
  await button(page, "Publikasikan").click();
  await expect(count("Dipublikasikan")).toHaveText("13");
  await expect(library.getByText("Tidak ada Draft")).toBeVisible();

  // Both published OE are acuan of the Kalkulator OE.
  await calculator.click();
  await estimate(page, "sewa ponton", "hari", "3");
  await expect(references(page)).toContainText("OE-Perbaikan-Dermaga.xlsx");
  await expect(references(page)).toContainText("2022");
  await page.getByRole("main").getByRole("link", { name: "Bank Data OE", exact: true }).click();
  await tools(page)
    .getByRole("link", { name: /Kalkulator OE/ })
    .click();
  await estimate(page, "pengecatan pipa penyalur", "m²", "10");
  const fromDrive = references(page).getByRole("row").filter({ hasText: "OE Historis 2023.xlsx" });
  await expect(fromDrive).toHaveCount(1);
  await expect(fromDrive).toContainText("2023");
  await expect(fromDrive).toContainText("Rp50.000");
});

test("the Kalkulator OE estimates with acuan and says when none matches", async ({
  page,
}, info) => {
  await page.goto("/bank");
  await tools(page)
    .getByRole("link", { name: /Kalkulator OE/ })
    .click();
  await expect(page).toHaveURL(/\/bank\/kalkulator$/);

  await estimate(page, "Pengecatan tangki", "m²", "10");
  await expect(references(page).getByRole("row")).toHaveCount(7);
  await expect(result(page)).toContainText("Rp94.400 / m²");
  await expect(result(page)).toContainText("10 m² × Rp94.400 / m²");
  await expect(result(page).locator("strong", { hasText: "Rp944.000" })).toBeVisible();
  await expect(
    result(page).getByText("6 acuan · Rp85.000 – Rp104.000 / m²", { exact: true }),
  ).toBeVisible();
  await expect(references(page).getByRole("columnheader", { name: "Volume" })).toBeVisible();
  await expect(firstVolume(page)).toHaveText(/^[\d.,]+ m²$/);
  await noTableSideScroll(references(page));
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("kalkulator.png"), fullPage: true });

  // Words that find nothing list the Acuan Mirip, priced only once they are used.
  await estimate(page, "katup gerbang 6 inci", "bh", "2");
  const similar = page.getByRole("table", { name: "4 acuan mirip" });
  await expect(similar.getByRole("row")).toHaveCount(5);
  await noTableSideScroll(similar);
  await expect(similar).toContainText("Gate valve 150# diameter 6 inci");
  await expect(similar).toContainText("Gate valve ANSI 150 flanged dia. 6 inci");
  await expect(similar).not.toContainText("8 inci");
  await expect(result(page)).toHaveCount(0);
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("kalkulator-acuan-mirip.png"), fullPage: true });
  await button(page, "Pakai acuan mirip").click();
  await expect(result(page)).toContainText("Rp15.148.150 / bh");
  await expect(
    result(page).getByText("4 acuan · Rp12.876.000 – Rp16.446.700 / bh", { exact: true }),
  ).toBeVisible();
  await expect(result(page).locator("strong", { hasText: "Rp30.296.300" })).toBeVisible();
  await expect(references(page).getByText("mirip", { exact: true })).toHaveCount(4);
  await expect(page.getByRole("table", { name: /acuan mirip/ })).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/\bAI\b|prediksi|skor|%/i);
  await noTableSideScroll(references(page));
  await noSideScroll(page);
  await page.screenshot({
    path: info.outputPath("kalkulator-acuan-mirip-dipakai.png"),
    fullPage: true,
  });

  await estimate(page, "Pengecatan tangki emas", "m²", "10");
  await expect(
    page.getByRole("status").getByText("Tidak ada acuan harga yang cocok."),
  ).toBeVisible();
  await expect(references(page)).toHaveCount(0);

  await button(page, "Reset").click();
  await expect(page.getByLabel("Uraian pekerjaan")).toHaveValue("");
  await expect(button(page, "Hitung estimasi")).toBeDisabled();
});

test("an OE Workspace Item waits for Pakai acuan mirip, which the Draft keeps", async ({
  page,
}, info) => {
  await page.goto(`/bank/workspace/${TANK.id}`);
  await button(page, "Tambah kelompok").click();
  await typeRow(page, "PERALATAN");
  await addItem(page, "I", "katup gerbang 6 inci", "2", "bh");

  // The words find nothing: the Item is Belum dihitung while its Acuan Mirip wait.
  await button(page, "Buka harga 1.1").click();
  const acuan = page.getByRole("region", { name: "Acuan harga 1.1" });
  const similar = acuan.getByRole("table", { name: "4 acuan mirip" });
  await expect(similar.getByRole("row")).toHaveCount(5);
  expect(await amounts(page, "1.1")).toEqual(["–", "–", "Belum dihitung"]);
  await expect(footer(page)).toContainText("0 dari 1 item dihitung");
  await noTableSideScroll(similar);
  await noSideScroll(page);
  await page.screenshot({ path: info.outputPath("oe-workspace-acuan-mirip.png"), fullPage: true });

  await button(acuan, "Pakai acuan mirip").click();
  await expect
    .poll(() => amounts(page, "1.1"))
    .toEqual(["Rp28.677.600", "Rp1.618.700", "Rp30.296.300"]);
  await expect(acuan.getByText("mirip", { exact: true })).toHaveCount(4);
  await expect(button(acuan, "Pakai acuan mirip")).toHaveCount(0);
  await expect(footer(page)).toContainText("1 dari 1 item dihitung");
  await noTableSideScroll(acuan.getByRole("table"));
  await noSideScroll(page);
  await page.screenshot({
    path: info.outputPath("oe-workspace-acuan-mirip-dipakai.png"),
    fullPage: true,
  });

  // Saved with the Draft: opened again, the Item is priced with the Acuan Mirip at once.
  await button(page, "Simpan draft").click();
  await expect(button(page, "Simpan draft")).toBeDisabled();
  await openInApp(page, "/bank/workspace");
  await openInApp(page, `/bank/workspace/${TANK.id}`);
  await expect
    .poll(() => amounts(page, "1.1"))
    .toEqual(["Rp28.677.600", "Rp1.618.700", "Rp30.296.300"]);
  await button(page, "Buka harga 1.1").click();
  await expect(
    page.getByRole("region", { name: "Acuan harga 1.1" }).getByText("mirip", { exact: true }),
  ).toHaveCount(4);
});

test("Detail Pengadaan closes the OE upload while OE Workspace holds a Draft", async ({ page }) => {
  await page.goto(`/pengadaan/${TANK.id}?sumber=manual`);
  await expect(page.getByLabel("Pilih berkas dokumen")).toBeAttached();
  await page.getByRole("link", { name: "Susun di OE Workspace" }).click();
  await expect(page).toHaveURL(`/bank/workspace/${TANK.id}`);
  await button(page, "Tambah kelompok").click();
  await typeRow(page, "PEKERJAAN PERSIAPAN");
  await expect(table(page).locator(".oew-num")).toHaveText(["I"]);

  // The Draft is the OE of the Pengadaan: the card says so and the upload is closed.
  await openInApp(page, `/pengadaan/${TANK.id}`);
  await expect(page.getByText("OE sedang disusun di OE Workspace")).toBeVisible();
  await expect(page.getByLabel("Pilih berkas dokumen")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Susun di OE Workspace" })).toHaveCount(0);
  await page.getByRole("link", { name: "Lanjutkan", exact: true }).click();
  await expect(page).toHaveURL(`/bank/workspace/${TANK.id}`);
  await expect(table(page).locator(".oew-num")).toHaveText(["I"]);

  // Hapus draft opens the upload again.
  await button(page, "Hapus draft").click();
  await button(page.getByRole("dialog", { name: "Hapus draft OE?" }), "Hapus draft").click();
  await expect(page).toHaveURL(/\/bank\/workspace$/);
  await openInApp(page, `/pengadaan/${TANK.id}?sumber=manual`);
  await expect(page.getByLabel("Pilih berkas dokumen")).toBeAttached();
  await expect(page.getByText("OE sedang disusun di OE Workspace")).toHaveCount(0);
});
