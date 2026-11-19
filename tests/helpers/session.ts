import { test as base } from "@playwright/test";
import type { BrowserContext } from "@playwright/test";

export { expect } from "@playwright/test";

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
