import type { Page } from "@playwright/test";

/** Picks a Fungsi from the "Fungsi" dropdown on the current form. */
export async function pickFungsi(page: Page, fungsi = "Asset Operation Kalimantan") {
  await page.getByRole("combobox", { name: "Fungsi", exact: true }).click();
  await page.getByRole("option", { name: fungsi, exact: true }).click();
}

/** Fills Fungsi and Kategori Pengadaan in the Tambah pengadaan form. */
export async function fillProcurementKind(page: Page, fungsi?: string) {
  await pickFungsi(page, fungsi);
  await page.getByRole("checkbox", { name: "Jasa", exact: true }).check();
}
