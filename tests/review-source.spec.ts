import { expect, test } from "./helpers/session";
import { FIRE, JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";
import { workStages } from "./helpers/work-stages";

const { karang, lumut } = JETTY.vendors;
const { tanjung } = PIPELINE.vendors;

test("confirmed OE opens the read-only spreadsheet across the page", async ({
  page,
  context,
}, info) => {
  await page.goto(await reviewPath(context, PIPELINE.id, PIPELINE.oe));
  await expect(page.getByRole("heading", { name: "Owner Estimate", exact: true })).toBeVisible();
  await expect(page.locator(".review-editor, #review-source")).toHaveCount(0);
  await expect(page.getByLabel("Kelompok harga yang digunakan")).toHaveCount(0);
  await expect(
    page.getByRole("tree", { name: "Daftar item" }).locator("input,textarea"),
  ).toHaveCount(0);
  const evidence = page.getByRole("region", { name: "Rincian item" });
  await expect(evidence).toContainText("Survei topografi jalur pipa");
  expect((await evidence.boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width * 0.85);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: info.outputPath("oe-spreadsheet.png"), fullPage: false });
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(page).not.toHaveURL(/review/);
});

async function openDrawer(page: import("@playwright/test").Page) {
  await expect(page.locator(".a5-review-header")).toBeVisible();
  const opener = page.getByRole("button", { name: "Periksa nilai", exact: true });
  if (await opener.count()) await opener.click();
  await expect(
    page.getByRole("complementary", { name: "Panel koreksi", exact: true }),
  ).toBeVisible();
}

test("native PDF and compact header retain correction, confirmation and vendor return", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const route = await reviewPath(context, JETTY.id, lumut.a5, lumut.id);
  const response = page.waitForResponse((response) =>
    response.url().endsWith(`/files/${lumut.a5}`),
  );
  await page.goto(route);
  const file = await response;
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("application/pdf");
  // Chrome exposes its plugin HTML for navigated PDFs; fetch source bytes separately.
  const bytes = await page.request.get(`/files/${lumut.a5}`);
  expect((await bytes.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const pdf = page.locator("embed.review-pdf-preview");
  await expect(pdf).toHaveAttribute("type", "application/pdf");
  await expect(pdf).toHaveAttribute("src", `/files/${lumut.a5}`);
  await expect(
    page.locator("header").getByRole("heading", { name: lumut.a5, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Tutup|Tampilkan) bukti sumber$/ })).toHaveCount(
    0,
  );
  await expect(page.locator("#review-source > .panel-header")).toHaveCount(0);
  await expect(
    page.locator(".review-document-bar, .review-document-identity, .pdf-preview-toolbar"),
  ).toHaveCount(0);
  await expect(page.getByText(`${JETTY.number} · ${lumut.name}`, { exact: true })).toHaveCount(0);
  await expect(page.getByText("Terkonfirmasi", { exact: true })).toHaveCount(0);
  await openDrawer(page);
  await expect(
    page.getByText("Sesuaikan dengan data terlampir sebenarnya pada Form A5", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Harga Penawaran Barang", { exact: true })).toHaveValue(
    "2.529.301.000",
  );
  await expect(page.getByLabel("Harga Penawaran Jasa", { exact: true })).toHaveValue(
    "1.643.307.000",
  );
  await expect(page.getByLabel("Komponen Bukan Biaya", { exact: true })).toHaveValue("90.000.000");
  // The reading gives TKDN Jasa 21,6%; the Form A5 prints 31,6%.
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("21,6");
  const sourceBounds = await pdf.boundingBox();
  const editorBounds = await page.locator(".review-editor").boundingBox();
  if (page.viewportSize()!.width >= 900) {
    expect(sourceBounds!.width).toBeGreaterThan(editorBounds!.width * 1.8);
    expect(editorBounds!.x).toBeGreaterThan(sourceBounds!.x);
  }
  expect(sourceBounds!.height).toBeGreaterThan(page.viewportSize()!.height * 0.65);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.documentElement.scrollHeight <= innerHeight,
    ),
  ).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  // Browser plugin contents cannot be captured reliably; the source response is checked above.
  await page.screenshot({ path: info.outputPath("a5-drawer-open.png"), fullPage: false });
  // An unconfirmed Form A5 asks to keep it as a draft or discard it on leaving; a correction
  // asks to be saved or discarded once the Form A5 is confirmed.
  await page.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await page.getByLabel("TKDN jasa (%)", { exact: true }).fill("31.6");
  await expect(page.getByText("Dikoreksi", { exact: true })).toBeVisible();
  const originalFrame = await pdf.elementHandle();
  await page.getByRole("button", { name: "Tutup panel koreksi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Periksa nilai", exact: true })).toBeFocused();
  await expect(page.locator(".review-drawer")).toHaveAttribute("inert", "");
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toBeHidden();
  expect(await originalFrame!.evaluate((element) => element.isConnected)).toBe(true);
  await page.screenshot({ path: info.outputPath("a5-drawer-closed.png"), fullPage: false });
  await openDrawer(page);
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("31.6");
  await page.getByLabel("TKDN jasa (%)", { exact: true }).press("Escape");
  await expect(page.getByRole("button", { name: "Periksa nilai", exact: true })).toBeFocused();
  await expect(pdf).toBeVisible();
  await openDrawer(page);
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("31.6");
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  const leave = page.getByRole("dialog", { name: "Perubahan belum disimpan", exact: true });
  await expect(
    leave.getByText("Simpan atau buang koreksi sebelum keluar.", { exact: true }),
  ).toBeVisible();
  await expect(leave.getByRole("button", { name: "Buang perubahan", exact: true })).toHaveClass(
    /danger/,
  );
  await expect(leave.getByRole("button", { name: "Simpan", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("review-leave-dialog.png"), fullPage: false });
  await leave.getByRole("button", { name: "Tutup dialog", exact: true }).click();
  await expect(leave).toHaveCount(0);
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("31.6");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Kembali ke pengadaan", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`tab=dokumen&vendor=${lumut.id}`));
  await page
    .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
    .getByRole("link", { name: "Buka Form A5", exact: true })
    .click();
  await openDrawer(page);
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("31,6");
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("drawer motion supports interruption, keyboard and reduced motion", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(await reviewPath(context, JETTY.id, lumut.a5, lumut.id));
  await openDrawer(page);
  expect(
    await page.locator(".review-drawer-content").evaluate((element) =>
      getComputedStyle(element)
        .transitionDuration.split(",")
        .some((value) => parseFloat(value) >= 0.2),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Tutup nilai", exact: true }).click();
  await page.getByRole("button", { name: "Periksa nilai", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Tutup panel koreksi", exact: true }),
  ).toBeFocused();
  await page.getByLabel("TKDN jasa (%)", { exact: true }).fill("32");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page.locator(".review-drawer-content").evaluate((element) =>
      getComputedStyle(element)
        .transitionDuration.split(",")
        .every((value) => parseFloat(value) <= 0.001),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Tutup panel koreksi", exact: true }).click();
  await openDrawer(page);
  await expect(page.getByLabel("TKDN jasa (%)", { exact: true })).toHaveValue("32");
});

test("A5 warnings stay visible on the review screen without a checkbox", async ({
  page,
  context,
}) => {
  // Arunika's Form A5 prints totals Rp10.000 above the sum of its lines.
  await page.goto(
    await reviewPath(
      context,
      FIRE.id,
      "Form-A5-Arunika-Pelita-Safetindo.pdf",
      "vendor-arunika-pelita",
    ),
  );
  const warning = page.locator(".a5-review-notice");
  await expect(warning).toBeVisible();
  await expect(warning).toContainText(
    "Jumlah Nilai Penawaran: tercetak Rp7.220.010.000, hasil hitung Rp7.220.000.000.",
  );
  await expect(page.getByRole("checkbox", { name: /Saya telah memeriksa/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Konfirmasi data", exact: true })).toHaveCount(0);
});

test("a Form A5 counts for evaluation once confirmed, not when left as a draft", async ({
  page,
}) => {
  await page.goto(`/pengadaan/${JETTY.id}?tab=hea`);
  const lock = page.locator(".hea-result-empty");
  await expect(lock).toContainText("Buka Form A5 berikut");
  await expect(lock).toContainText(karang.a5);
  const stage = async (name: string) =>
    (await workStages(page)).getByRole("link", { name: new RegExp(`^${name} `) });
  const openForm = async () => {
    await (await stage("Dokumen")).click();
    await page.getByRole("link", { name: `${karang.name} · Buka dokumen`, exact: true }).click();
    await page
      .getByRole("dialog", { name: "Pilih Dokumen", exact: true })
      .getByRole("link", { name: "Buka Form A5", exact: true })
      .click();
    await expect(page.locator(".a5-review-header")).toBeVisible();
  };
  await openForm();
  await page.goBack();
  await page
    .getByRole("dialog", { name: "Simpan sebagai draf atau buang?", exact: true })
    .getByRole("button", { name: "Simpan sebagai draf", exact: true })
    .click();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await (await stage("HEA")).click();
  await expect(lock).toContainText(karang.a5);
  await openForm();
  await openDrawer(page);
  await page.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan", exact: true })).toBeDisabled();
  await page.goBack();
  await page.getByRole("button", { name: "Tutup dokumen vendor", exact: true }).click();
  await (await stage("HEA")).click();
  await expect(lock).toBeVisible();
  await expect(lock).not.toContainText(karang.a5);
});

test("vendor file removal requires confirmation and leaves the counterpart available", async ({
  page,
  context,
}, info) => {
  for (const [file, label] of [
    [tanjung.a5, "Form A5"],
    [tanjung.offer, "Rincian Penawaran"],
  ]) {
    await page.goto(await reviewPath(context, PIPELINE.id, file, tanjung.id));
    const remove = page
      .locator("header")
      .getByRole("button", { name: `Hapus ${label}`, exact: true });
    await expect(remove).toBeVisible();
    await expect(remove).toHaveCSS("color", "rgb(180, 35, 24)");
    await remove.click();
    const dialog = page.getByRole("dialog", { name: `Hapus ${label}?`, exact: true });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await page.screenshot({ path: info.outputPath(`delete-${file}.png`) });
    await dialog.getByRole("button", { name: `Hapus ${label}`, exact: true }).click();
    const documents = page.getByRole("dialog", { name: "Pilih Dokumen", exact: true });
    await expect(documents.getByRole("link", { name: `Buka ${label}`, exact: true })).toHaveCount(
      0,
    );
    const other = label === "Form A5" ? "Rincian Penawaran" : "Form A5";
    await expect(documents.getByRole("link", { name: `Buka ${other}`, exact: true })).toBeVisible();
  }
});

test("OE upload date and time use stacked icon rows", async ({ page }, info) => {
  await page.goto(`/pengadaan/${PIPELINE.id}?tab=dokumen`);
  const metadata = page.locator(".owner-estimate-uploaded");
  await expect(metadata.locator("small svg")).toHaveCount(2);
  const date = metadata.getByLabel(/^Tanggal unggah/);
  const time = metadata.getByLabel(/^Jam unggah/);
  expect((await time.boundingBox())!.y).toBeGreaterThan((await date.boundingBox())!.y);
  await expect(time).toContainText("WIB");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: info.outputPath("oe-upload-time.png"), fullPage: true });
});
