import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import path from "node:path";
import ExcelJS from "exceljs";
import { fillProcurementKind } from "./helpers/fungsi";
import { selectPriceVendor } from "./helpers/price-vendor";
import { leaderboardWhatIf, workStages } from "./helpers/work-stages";
import { serverAccounts } from "./helpers/server-accounts";
import { signInOnMasuk } from "./helpers/session";

// The mandatory flow on the HTTP runtime, against the local backend, with synthetic files only:
// Masuk → Pengadaan → Vendor → Form A5 → Preferensi → Hasil Evaluasi HEA → What-if → ekspor →
// Berita Acara → Riwayat, then a reload and a second Akun that sees the same result.
const file = (name: string) => path.resolve("public/files", name);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const run = process.env.PRISM_SERVER_RUN ?? "";

// The synthetic Form A5 are not in the layout the local reader knows, so the Evaluator types the
// five numbers. Cakra Embun has the lower total and ranks first. `hea` is the result of
// scripts/hea-oracle.py (Python Decimal, precision 50) at Preferensi 10% barang and 5% jasa.
const VENDORS = [
  {
    name: "PT Cakra Embun",
    hea: "1999362269.1795164667808871121264039596421092708928",
    a5: "Form-A5-Cakra-Embun.pdf",
    values: {
      hpb: "1200000000",
      hpj: "800000000",
      knb: "50000000",
      tkdnBarang: "30",
      tkdnJasa: "40",
    },
  },
  {
    name: "PT Tirta Pualam Sejati",
    hea: "2444520884.5208845208845208845208845208845208845209",
    a5: "Form-A5-Tirta-Pualam-Sejati.pdf",
    values: {
      hpb: "1500000000",
      hpj: "900000000",
      knb: "60000000",
      tkdnBarang: "20",
      tkdnJasa: "35",
    },
  },
] as const;

async function signIn(page: Page, email: string, password: string, name: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
  await signInOnMasuk(page, email, password);
  await expect(page.getByText(name).first()).toBeVisible();
}

test("the mandatory flow is kept on the server and seen by a second Akun", async ({
  page,
  browser,
}, info) => {
  const [first, second] = serverAccounts();
  const procurement = { name: `Pengecatan Tangki Uji ${run}`, number: `E2E-${run}` };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await test.step("Masuk", () => signIn(page, first.email, first.password, first.name));

  await test.step("buat Pengadaan dan tambah Vendor", async () => {
    await page.goto("/pengadaan");
    await button(page, "Tambah pengadaan").click();
    await page.getByLabel("Nama pengadaan", { exact: true }).fill(procurement.name);
    await fillProcurementKind(page);
    await button(page, "Buat pengadaan").click();
    await expect(page.getByRole("heading", { level: 1, name: procurement.name })).toBeVisible();
    // A new Pengadaan opens on Drive; Vendors are added under "Unggah manual".
    await page.getByRole("tab", { name: "Unggah manual", exact: true }).click();
    for (const vendor of VENDORS) {
      await button(page, "Tambah vendor").click();
      await button(page, "Isi nama vendor secara manual").click();
      await page.getByLabel("Nama badan usaha").fill(vendor.name);
      await page.getByRole("dialog").getByRole("button", { name: "Tambah vendor" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });

  await test.step("unggah, isi dan konfirmasi Form A5", async () => {
    for (const vendor of VENDORS) {
      await page.getByRole("link", { name: `${vendor.name} · Buka dokumen`, exact: true }).click();
      await page
        .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
        .getByLabel("Unggah Form A5", { exact: true })
        .setInputFiles(file(vendor.a5));
      await expect(page).toHaveURL(/\/review\//);
      await expect(page.getByText("Form A5 belum dapat dibaca otomatis.")).toBeVisible();
      const { hpb, hpj, knb, tkdnBarang, tkdnJasa } = vendor.values;
      await page.getByLabel("Harga Penawaran Barang", { exact: true }).fill(hpb);
      await page.getByLabel("Harga Penawaran Jasa", { exact: true }).fill(hpj);
      await page.getByLabel("Komponen Bukan Biaya", { exact: true }).fill(knb);
      await page.getByLabel("TKDN barang (%)", { exact: true }).fill(tkdnBarang);
      await page.getByLabel("TKDN jasa (%)", { exact: true }).fill(tkdnJasa);
      const save = button(page, "Simpan");
      await save.click();
      await expect(save).toBeDisabled();
      // The PDF shown next to the values is the stored file, read back from the server.
      await expect(page.locator("embed.review-pdf-preview")).toHaveAttribute(
        "src",
        /^\/api\/procurements\/.+\/content$/,
      );
      await button(page, "Kembali ke pengadaan").click();
      await expect(page).not.toHaveURL(/\/review\//);
      await button(page, "Tutup dokumen vendor").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });

  const board = page.getByRole("table", { name: "Leaderboard HEA", exact: true });
  await test.step("preferensi dan Hasil Evaluasi HEA", async () => {
    await (await workStages(page)).getByRole("link", { name: /^HEA/ }).click();
    await page.getByLabel("Preferensi barang (%)").fill("10");
    await page.getByLabel("Preferensi jasa (%)").fill("5");
    await expect(button(page, "Simpan")).toBeEnabled();
    await button(page, "Simpan").click();
    await expect(board.locator("tbody tr")).toHaveCount(2);
    await expect(board.locator("tbody tr").first()).toContainText(VENDORS[0].name);
    await expect(page.getByText(`Dihitung oleh ${first.name}`)).toBeVisible();
  });

  await test.step("What-if", async () => {
    await leaderboardWhatIf(page).click();
    await expect(page).toHaveURL(/\/what-if\//);
    const ranking = page.getByRole("region", { name: "Peringkat Vendor" });
    await expect(ranking.getByRole("listitem").first()).toContainText(VENDORS[0].name);
    await page.goBack();
    await expect(board).toBeVisible();
  });

  await test.step("ekspor Excel", async () => {
    const pending = page.waitForEvent("download");
    await button(page, "Ekspor Excel").click();
    const downloaded = await pending;
    const destination = info.outputPath("hea.xlsx");
    await downloaded.saveAs(destination);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(destination);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toContain("Rincian");
    const rows = JSON.stringify(workbook.getWorksheet("Rincian")!.getSheetValues());
    for (const vendor of VENDORS) {
      expect(rows).toContain(vendor.name);
      expect(rows).toContain(vendor.hea);
    }
  });

  await test.step("Berita Acara", async () => {
    const pending = page.waitForEvent("download");
    const rail = await workStages(page);
    await rail.getByRole("button", { name: /^Berita Acara/ }).click();
    // The Nomor Pengadaan is given by the server.
    expect((await pending).suggestedFilename()).toMatch(/^Berita Acara - PRC-\d{4}-\d+\.docx$/);
    // Ready again once the server has noted the download.
    await expect(rail.getByRole("button", { name: "Berita Acara Siap diunduh" })).toBeEnabled();
  });

  const history = async (who: Page) => {
    await who.goto("/riwayat");
    const row = who.getByRole("row").filter({ hasText: procurement.name });
    await expect(row.filter({ hasText: "Laporan Excel dibuat" })).toContainText(first.name);
    await expect(row.filter({ hasText: "Berita Acara dibuat" })).toContainText(first.name);
  };
  await test.step("Riwayat", () => history(page));

  await test.step("muat ulang", async () => {
    await page.reload();
    await page.goto("/pengadaan");
    await page.getByText(procurement.name).first().click();
    await page
      .getByRole("region", { name: "Pratinjau pengadaan", exact: true })
      .getByRole("link", { name: "Buka Pengadaan", exact: true })
      .click();
    await (await workStages(page)).getByRole("link", { name: /^HEA/ }).click();
    await expect(board.locator("tbody tr").first()).toContainText(VENDORS[0].name);
    await expect(page.getByText(`Dihitung oleh ${first.name}`)).toBeVisible();
    await expect(page.getByLabel("Preferensi barang (%)")).toHaveValue("10");
  });

  await test.step("Akun kedua melihat hasil yang sama", async () => {
    const context = await browser.newContext();
    const other = await context.newPage();
    other.on("pageerror", (error) => errors.push(error.message));
    await signIn(other, second.email, second.password, second.name);
    await other.goto(page.url());
    const otherBoard = other.getByRole("table", { name: "Leaderboard HEA", exact: true });
    await expect(otherBoard.locator("tbody tr")).toHaveCount(2);
    await expect(otherBoard.locator("tbody tr").first()).toContainText(VENDORS[0].name);
    await expect(other.getByText(`Dihitung oleh ${first.name}`)).toBeVisible();
    await history(other);
    await context.close();
  });

  await test.step("hasil ikut perintah; muat ulang yang gagal diberitahukan", async () => {
    // The Vendor and the new Hasil Evaluasi are saved together; only reading them back fails.
    await page.route("**/api/hea/evaluations", (route) => route.abort("connectionrefused"));
    await (await workStages(page)).getByRole("link", { name: /^Dokumen/ }).click();
    await button(page, "Tambah vendor").click();
    await button(page, "Isi nama vendor secara manual").click();
    await page.getByLabel("Nama badan usaha").fill("PT Tanpa Form A5");
    await page.getByRole("dialog").getByRole("button", { name: "Tambah vendor" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The page's success toast does not cover the failed read.
    await expect(page.getByRole("alert")).toHaveText(
      "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    );
    await page.unroute("**/api/hea/evaluations");
    await page.reload();
    await (await workStages(page)).getByRole("link", { name: /^HEA/ }).click();
    await expect(
      page.getByText("Hasil parsial · Belum dievaluasi: PT Tanpa Form A5."),
    ).toBeVisible();
    await expect(board.locator("tbody tr")).toHaveCount(2);
  });

  expect(errors).toEqual([]);
});

test("a failed read of the team's data is shown, not an empty PRISM", async ({ page }) => {
  const [first] = serverAccounts();
  await signIn(page, first.email, first.password, first.name);
  // The session answers; the list of Pengadaan does not.
  await page.route("**/api/procurements", (route) => route.abort("connectionrefused"));
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText(
    "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
  );
  await page.unroute("**/api/procurements");
});

// OE and Rincian Penawaran: the browser reads the synthetic XLSX, the server keeps the file and
// the table. Row 22 of the Rincian OE sheet is work line 1.3.1, Material Rp37.826.300.
test("OE and Rincian Penawaran are kept on the server and seen by a second Akun", async ({
  page,
  browser,
}, info) => {
  const [first, second] = serverAccounts();
  const procurement = { name: `Penggantian Pipa Uji ${run}`, number: `E2E-OE-${run}` };
  const vendor = "PT Tanjung Arus Pipindo";
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cell = (who: Page) =>
    who
      .getByRole("tree", { name: "Daftar item" })
      .locator('[data-source-row="22"] [data-field="material"]');
  const openOE = async (who: Page) => {
    await who
      .locator(".owner-estimate-document")
      .getByRole("link", { name: "Lihat", exact: true })
      .click();
    await expect(who.getByRole("tree", { name: "Daftar item" })).toBeVisible();
  };

  await test.step("Masuk, Pengadaan dan Vendor", async () => {
    await signIn(page, first.email, first.password, first.name);
    await page.goto("/pengadaan");
    await button(page, "Tambah pengadaan").click();
    await page.getByLabel("Nama pengadaan", { exact: true }).fill(procurement.name);
    await fillProcurementKind(page);
    await button(page, "Buat pengadaan").click();
    await expect(page.getByRole("heading", { level: 1, name: procurement.name })).toBeVisible();
    await button(page, "Tambah vendor").click();
    await button(page, "Isi nama vendor secara manual").click();
    await page.getByLabel("Nama badan usaha").fill(vendor);
    await page.getByRole("dialog").getByRole("button", { name: "Tambah vendor" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
  const procurementUrl = page.url().split("?")[0];

  await test.step("unggah OE, koreksi satu sel, simpan", async () => {
    await page.goto(`${procurementUrl}?tab=dokumen`);
    await page
      .getByLabel("Pilih berkas dokumen", { exact: true })
      .setInputFiles(file("OE-Penggantian-Pipa-Penyalur.xlsx"));
    await expect(page).toHaveURL(/\/review\/[0-9a-f-]{36}$/);
    await expect(cell(page)).toContainText("37.826.300");
    // The original file is opened from the server.
    await expect(page.getByRole("link", { name: "Buka berkas asli", exact: true })).toHaveAttribute(
      "href",
      /^\/api\/procurements\/.+\/content$/,
    );
    await button(page, "Edit OE").click();
    const editor = page.getByLabel("Jumlah Harga Material 1.3.1", { exact: true });
    await editor.fill("300.000");
    await editor.press("Tab");
    await button(page, "Kembali ke pengadaan").click();
    await page
      .getByRole("dialog", { name: "Perubahan belum disimpan" })
      .getByRole("button", { name: "Simpan Perubahan", exact: true })
      .click();
    await expect(page).not.toHaveURL(/\/review\//);
  });

  await test.step("unggah Rincian Penawaran, konfirmasi", async () => {
    await page.goto(procurementUrl);
    await page.getByRole("link", { name: `${vendor} · Buka dokumen`, exact: true }).click();
    await page
      .getByLabel("Unggah Rincian Penawaran", { exact: true })
      .setInputFiles(file("Penawaran-Tanjung-Arus-Pipindo.xlsx"));
    await expect(page).toHaveURL(/\/review\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    // Konfirmasi keeps the table and returns to the Pengadaan; the server calculates Harga Timpang in that request.
    const confirmed = page.waitForResponse(
      (r) => r.url().endsWith("/spreadsheet/confirmation") && r.ok(),
    );
    await button(page, "Konfirmasi").click();
    await confirmed;
    await expect(page).not.toHaveURL(/\/review\//);
  });

  // The server pairs the confirmed rows and classifies 314 Komponen Item, 12 of them Timpang
  // (the browser's calculation of the same files gives the same rows).
  const priceResult = async (who: Page) => {
    await who.goto(`${procurementUrl}?tab=harga`);
    await selectPriceVendor(who, vendor);
    const overview = who.getByRole("region", { name: "Overview Harga Timpang" });
    await expect(overview.getByText("314 item terklasifikasi").first()).toBeVisible();
    await expect(overview.locator(".evaluation-result-byline")).toContainText(
      `Dihitung oleh ${first.name}`,
    );
    await expect(overview).toContainText("12 item");
  };

  await test.step("Harga Timpang dihitung server dan diekspor", async () => {
    await priceResult(page);
    const pending = page.waitForEvent("download");
    await button(page, "Ekspor Excel").click();
    const destination = info.outputPath("harga-timpang.xlsx");
    await (await pending).saveAs(destination);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(destination);
    const sheet = workbook.getWorksheet("Rekap File Harga Timpang")!;
    // The gate valve Material is offered at exactly 110% of OE: not Timpang.
    const valve = sheet.getColumn("B").values.indexOf("3.2.10");
    expect(sheet.getCell(`Z${valve}`).value).toBe(1.1);
    expect(sheet.getCell(`AB${valve}`).value).toBe("Harga Tidak Timpang");
  });

  await test.step("muat ulang: OE terkoreksi dan Penawaran tetap ada", async () => {
    await page.goto(`${procurementUrl}?tab=dokumen`);
    await page.reload();
    await openOE(page);
    await expect(cell(page)).toContainText("300.000");
    await expect(button(page, "Edit OE")).toBeEnabled();
    await page.goto(procurementUrl);
    await expect(page.getByLabel("Rincian Penawaran: buka dokumen").first()).toBeVisible();
    await page.reload();
    await priceResult(page);
  });

  await test.step("Akun kedua melihat OE dan Penawaran yang sama", async () => {
    const context = await browser.newContext();
    const other = await context.newPage();
    other.on("pageerror", (error) => errors.push(error.message));
    await signIn(other, second.email, second.password, second.name);
    await other.goto(`${procurementUrl}?tab=dokumen`);
    await openOE(other);
    await expect(cell(other)).toContainText("300.000");
    await other.goto(procurementUrl);
    await expect(other.getByLabel("Rincian Penawaran: buka dokumen").first()).toBeVisible();
    await priceResult(other);
    await other.goto("/riwayat");
    const row = other.getByRole("row").filter({ hasText: procurement.name });
    await expect(
      row.filter({ hasText: "OE-Penggantian-Pipa-Penyalur.xlsx disimpan dan dikonfirmasi" }),
    ).toContainText(first.name);
    await context.close();
  });

  expect(errors).toEqual([]);
});

// Folder Pengadaan against a backend started with its pretend Drive (backend
// compose.drive-test.yaml), which serves synthetic files of public/files. The browser never
// talks to Google: the check runs on the server and the files come from PRISM.
const DRIVE_LINK = "https://drive.google.com/drive/folders/uji-e2e-dermaga";
const DRIVE_FOLDER = "Perbaikan Dermaga Uji E2E";
const DRIVE_VENDOR = "Karang Bahari Wiratama";
test("a Folder Pengadaan is checked, taken and reviewed on the server, and kept for every Akun", async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.PRISM_FAKE_DRIVE !== "1",
    "Needs the backend of compose.drive-test.yaml (PRISM_FAKE_DRIVE=1).",
  );
  const [first, second] = serverAccounts();
  const procurement = { name: `Perbaikan Dermaga Uji ${run}`, number: `E2E-DRIVE-${run}` };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const card = (who: Page) => who.getByRole("region", { name: "Link Google Drive", exact: true });
  const preview = page.getByRole("region", { name: DRIVE_FOLDER, exact: true });
  const documentButton = (kind: string) =>
    page
      .getByRole("group", { name: "Dokumen", exact: true })
      .getByRole("button")
      .filter({ has: page.getByText(kind, { exact: true }) });
  const press = async (name: string) => {
    const target = button(page, name);
    await target.scrollIntoViewIfNeeded();
    await target.click();
  };

  await test.step("Masuk dan Pengadaan baru", async () => {
    await signIn(page, first.email, first.password, first.name);
    await page.goto("/pengadaan");
    await button(page, "Tambah pengadaan").click();
    await page.getByLabel("Nama pengadaan", { exact: true }).fill(procurement.name);
    await fillProcurementKind(page);
    await button(page, "Buat pengadaan").click();
    await expect(page.getByRole("heading", { level: 1, name: procurement.name })).toBeVisible();
  });
  const procurementUrl = page.url().split("?")[0];

  await test.step("Periksa folder di server, lalu pratinjau", async () => {
    await page.getByRole("tab", { name: "Link Google Drive", exact: true }).click();
    const field = card(page).getByLabel("Link Google Drive", { exact: true });
    await field.fill(DRIVE_LINK);
    await card(page).getByRole("button", { name: "Periksa folder", exact: true }).click();
    // Earlier runs linked the same folder to their Pengadaan.
    const keep = card(page).getByRole("button", { name: "Tetap pakai", exact: true });
    await expect(preview.or(keep)).toBeVisible();
    if (await keep.isVisible()) await keep.click();
    await expect(preview).toBeVisible();
    await expect(preview.getByText("OE-Perbaikan-Dermaga.xlsx", { exact: true })).toBeVisible();
    await expect(
      preview.getByText("Form-A5-Karang-Bahari-Wiratama.pdf", { exact: true }),
    ).toBeVisible();
    // Listed under "Tidak dipakai", which starts folded.
    await expect(preview.getByText("Notulen rapat.docx", { exact: true })).toHaveCount(1);
    await preview.getByRole("button", { name: "Ambil 3 berkas", exact: true }).click();
  });

  const done = page.locator(".drive-review-progress");
  await test.step("review OE, Form A5 dan Rincian Penawaran dari berkas yang disimpan server", async () => {
    await expect(page.getByRole("heading", { level: 1, name: DRIVE_FOLDER })).toBeVisible();
    await expect(page).toHaveURL(/\/impor-drive\/[0-9a-f-]{36}$/);
    // The OE was read in the browser from the bytes the server kept.
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    await press("Konfirmasi");
    await page.getByRole("tab", { name: new RegExp(DRIVE_VENDOR) }).click();
    await expect(done).toHaveText("1 dari 3 selesai");
    await documentButton("Form A5").click();
    await expect(page.getByLabel("Nama Vendor", { exact: true })).toHaveValue(DRIVE_VENDOR);
    await page.getByLabel("Nama Vendor", { exact: true }).fill(`PT ${DRIVE_VENDOR}`);
    const { hpb, hpj, knb, tkdnBarang, tkdnJasa } = VENDORS[0].values;
    await page.getByLabel("Harga Penawaran Barang", { exact: true }).fill(hpb);
    await page.getByLabel("Harga Penawaran Jasa", { exact: true }).fill(hpj);
    await page.getByLabel("Komponen Bukan Biaya", { exact: true }).fill(knb);
    await page.getByLabel("TKDN barang (%)", { exact: true }).fill(tkdnBarang);
    await page.getByLabel("TKDN jasa (%)", { exact: true }).fill(tkdnJasa);
    await press("Simpan");
    await expect(documentButton("Form A5")).toContainText("Terkonfirmasi");
    await documentButton("Rincian Penawaran").click();
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    await press("Konfirmasi");
    await expect(documentButton("Rincian Penawaran")).toContainText("Terkonfirmasi");
    await expect(done).toHaveText("3 dari 3 selesai");
    await press("Selesai");
    await expect(page).toHaveURL(new RegExp(`${procurementUrl}$`));
  });

  await test.step("muat ulang: folder tertaut, dokumen tersimpan, Periksa lagi tanpa berkas baru", async () => {
    await page.reload();
    await expect(card(page).getByRole("link", { name: DRIVE_FOLDER, exact: true })).toHaveAttribute(
      "href",
      DRIVE_LINK,
    );
    await expect(page.locator(".owner-estimate-document")).toContainText(
      "OE-Perbaikan-Dermaga.xlsx",
    );
    const vendor = page.locator(".procurement-vendor-card");
    await expect(vendor).toContainText(`PT ${DRIVE_VENDOR}`);
    await expect(vendor.getByRole("link", { name: "Form A5: buka dokumen" })).toBeVisible();
    await expect(
      vendor.getByRole("link", { name: "Rincian Penawaran: buka dokumen" }),
    ).toBeVisible();
    await card(page).getByRole("button", { name: "Periksa lagi", exact: true }).click();
    await expect(
      preview.getByText("Tidak ada berkas baru atau berubah.", { exact: true }),
    ).toBeVisible();
    await preview.getByRole("button", { name: "Batal", exact: true }).click();
  });

  await test.step("Akun kedua melihat folder dan dokumen yang sama", async () => {
    const context = await browser.newContext();
    const other = await context.newPage();
    other.on("pageerror", (error) => errors.push(error.message));
    await signIn(other, second.email, second.password, second.name);
    await other.goto(procurementUrl);
    await expect(card(other).getByRole("link", { name: DRIVE_FOLDER, exact: true })).toBeVisible();
    await expect(other.locator(".procurement-vendor-card")).toContainText(`PT ${DRIVE_VENDOR}`);
    await context.close();
  });

  expect(errors).toEqual([]);
});
