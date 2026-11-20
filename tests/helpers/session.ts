import { expect, test as base } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { SAMPLE_ACCOUNTS } from "../../src/infrastructure/local/fixtures/synthetic/accounts";

export { expect };

/** The example Akun suites work as, from the README table. */
export const EXAMPLE_ACCOUNT = { id: "akun-dewi", email: "dewi@contoh.test" } as const;

/**
 * Signs every new tab of the context in as `accountId` before PRISM loads, the way the mock
 * adapter remembers a tab's session. Only the first load of a tab is signed in, so a reload after
 * Keluar stays signed out.
 */
export async function signInContext(context: BrowserContext, accountId = EXAMPLE_ACCOUNT.id) {
  await context.addInitScript((id) => {
    // Frames such as the PDF viewer have no storage of their own and are not PRISM.
    if (window !== window.top) return;
    try {
      if (window.sessionStorage.getItem("prism.test.signed-in")) return;
      window.sessionStorage.setItem("prism.test.signed-in", "1");
      window.sessionStorage.setItem("prism.session.v1", id);
    } catch {
      // about:blank before the first navigation has no PRISM storage either.
    }
  }, accountId);
}

/** Playwright's `test`, with every page already signed in to PRISM. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await signInContext(context);
    await use(context);
  },
});

/** The password of an example Akun, from the same table as the README. */
export function examplePassword(identifier: string) {
  const sample = SAMPLE_ACCOUNTS.find(
    ({ account }) => account.email === identifier || account.username === identifier,
  );
  if (!sample) throw new Error(`${identifier} is not an example Akun.`);
  return sample.password;
}

/** Types an example Akun into the open Masuk page and presses Enter. */
export async function signInOnMasuk(page: Page, identifier: string, password?: string) {
  await page.getByLabel("Email atau username", { exact: true }).fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password ?? examplePassword(identifier));
  await page.keyboard.press("Enter");
}

/** Keluar from the sidebar, or from the navigation drawer on a narrow screen. */
export async function signOut(page: Page) {
  const drawerButton = page.getByRole("button", { name: "Buka navigasi", exact: true });
  if (await drawerButton.isVisible()) await drawerButton.click();
  await page
    .getByRole("navigation", { name: "Navigasi umum" })
    .getByRole("button", { name: "Keluar", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Keluar dari PRISM?" })
    .getByRole("button", { name: "Keluar", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
}

/**
 * Opens a PRISM address without reloading, as a link would. The team's data lives in the tab's
 * memory, so a reload would bring back the example data and drop what the test did.
 */
export async function openInApp(page: Page, address: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, address);
  await expect(page).toHaveURL(address);
}
