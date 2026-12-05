import type { Page } from "@playwright/test";

const narrow = (page: Page) => page.viewportSize()!.width < 1024;

/** The column of Tahap Kerja of Detail Pengadaan; below 1024 px it is opened from its drawer. */
export async function workStages(page: Page) {
  if (narrow(page)) await page.getByRole("button", { name: /^Tahap: / }).click();
  return page.getByRole("navigation", { name: "Tahap Kerja" });
}

/** Closes the drawer of Tahap Kerja below 1024 px once the column is no longer needed. */
export async function closeWorkStages(page: Page) {
  if (!narrow(page)) return;
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Tahap Kerja" }).waitFor({ state: "detached" });
}
