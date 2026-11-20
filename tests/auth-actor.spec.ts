import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openInApp, signInOnMasuk, signOut } from "./helpers/session";
import { PIPELINE, TANK } from "./helpers/synthetic";

const EXAMPLE_MEMBERS = /Dewi Anggraini|Bayu Pratama|Sari Kusuma/;

/** Saves other Preferensi on the HEA tab of the Pengadaan with the two Vendors Seri. */
async function calculateHEA(page: Page, goods: string) {
  await openInApp(page, `/pengadaan/${TANK.id}?tab=hea`);
  await page.getByLabel("Preferensi barang (%)").fill(goods);
  await page
    .locator(".hea-preferences")
    .getByRole("button", { name: "Simpan", exact: true })
    .click();
  await expect(page.locator(".hea-preferences").getByRole("button")).toHaveText("Simpan");
}

const heaByline = (page: Page) => page.locator(".evaluation-result-byline").first();

/** The "Oleh" cell of the newest Riwayat row of one kind of Aktivitas on the tank Pengadaan. */
async function riwayatBy(page: Page, kind: string) {
  await openInApp(page, "/riwayat");
  const table = page.getByRole("table", { name: "Aktivitas", exact: true });
  await expect(page.getByRole("columnheader", { name: "Oleh", exact: true })).toBeVisible();
  return table
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: kind, exact: true }) })
    .filter({ has: page.getByRole("link", { name: TANK.name, exact: true }) })
    .first()
    .getByRole("cell")
    .nth(2);
}

/** Changes one Form A5 cell in What-if and saves the simulation as a Skenario. */
async function saveScenario(page: Page, name: string) {
  await openInApp(page, `/what-if/${TANK.id}`);
  const vendor = TANK.vendors.sungai.name;
  await page.getByRole("button", { name: "Pilih Vendor", exact: true }).click();
  await page.getByRole("option", { name: vendor, exact: true }).click();
  const material = page
    .getByRole("table", { name: `Form A5 ${vendor}` })
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "Bahan Baku / Material Langsung", exact: true }),
    })
    .first()
    .locator("td.what-if-cell")
    .first();
  await material.getByRole("button").click();
  await page.getByRole("textbox", { name: /^Nilai baru/ }).fill("415800000");
  await page.getByRole("button", { name: "Simpan skenario", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Simpan skenario" });
  await dialog.getByLabel("Nama").fill(name);
  await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("each record names the Akun that made it, and another Akun records another name", async ({
  page,
}) => {
  await page.goto(`/masuk?ke=${encodeURIComponent(`/pengadaan/${TANK.id}?tab=hea`)}`);
  await signInOnMasuk(page, "dewi@contoh.test");
  await expect(page.getByRole("heading", { name: TANK.name, level: 1 })).toBeVisible();
  // The example result names the example member who calculated it.
  await expect(heaByline(page)).toHaveText(
    new RegExp(`^Dihitung oleh (${EXAMPLE_MEMBERS.source}) · `),
  );

  await calculateHEA(page, "7");
  await expect(heaByline(page)).toHaveText(/^Dihitung oleh Dewi Anggraini · /);
  await expect(await riwayatBy(page, "Evaluasi selesai")).toHaveText("Dewi Anggraini");
  await openInApp(page, "/");
  await expect(
    page.getByRole("region", { name: "Aktivitas", exact: true }).getByRole("listitem").first(),
  ).toContainText("Dewi Anggraini");

  await saveScenario(page, "Skenario Dewi");

  await openInApp(page, "/");
  await signOut(page);
  await signInOnMasuk(page, "bayu@contoh.test");
  await expect(page).toHaveURL("/");

  await calculateHEA(page, "6");
  await expect(heaByline(page)).toHaveText(/^Dihitung oleh Bayu Pratama · /);
  const newest = await riwayatBy(page, "Evaluasi selesai");
  await expect(newest).toHaveText("Bayu Pratama");
  // Dewi's earlier calculation still names her.
  await expect(
    page
      .getByRole("table", { name: "Aktivitas", exact: true })
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: "Evaluasi selesai", exact: true }) })
      .filter({ has: page.getByRole("link", { name: TANK.name, exact: true }) })
      .filter({ hasText: "Dewi Anggraini" }),
  ).not.toHaveCount(0);

  // Bayu sees Dewi's Skenario Tersimpan as hers.
  await openInApp(page, "/what-if");
  await page
    .getByRole("textbox", { name: "Cari Pengadaan atau Skenario Tersimpan" })
    .fill("Skenario Dewi");
  const found = page.getByRole("list", { name: "Skenario Tersimpan yang ditemukan" });
  await expect(found.getByRole("listitem")).toHaveCount(1);
  await expect(found.getByRole("listitem")).toContainText("Dewi Anggraini · ");
  await found.getByRole("link", { name: "Buka Skenario Dewi" }).click();
  await expect(page.getByText("Disimpan oleh Dewi Anggraini", { exact: true })).toBeVisible();

  // Harga Timpang names who calculated its result too.
  await openInApp(
    page,
    `/pengadaan/${PIPELINE.id}?tab=harga&vendor=${PIPELINE.vendors.tanjung.id}`,
  );
  await expect(
    page
      .getByRole("region", { name: "Overview Harga Timpang" })
      .locator(".evaluation-result-byline"),
  ).toHaveText(new RegExp(`^Dihitung oleh (${EXAMPLE_MEMBERS.source}) · `));
});
