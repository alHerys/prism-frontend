import type { Locator, Page } from "@playwright/test";

/** The list on /pengadaan. */
export const procurementList = (page: Page) =>
  page.getByRole("region", { name: "Daftar pengadaan", exact: true });

/** The rows of the list: a button in a list item, named by its Pengadaan alone. */
export const procurementRows = (list: Locator) => list.getByRole("listitem").getByRole("button");
