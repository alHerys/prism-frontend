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

/** The What-if button of the Leaderboard HEA, beside the What-if link in the column of Tahap Kerja. */
export const leaderboardWhatIf = (page: Page) =>
  page
    .getByRole("link", { name: "What-if", exact: true })
    .and(page.locator(":not(nav[aria-label='Tahap Kerja'] a)"));
