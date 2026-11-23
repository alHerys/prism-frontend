import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { fillProcurementKind } from "./helpers/fungsi";

const SHORT_SESSION = { email: "sesi-singkat@contoh.test", password: "Contoh-Prism-26" };

const expiredDialog = (page: Page) => page.getByRole("dialog", { name: "Sesi berakhir" });
const dialogPassword = (page: Page) => expiredDialog(page).getByLabel("Password", { exact: true });

/** Signs in on Masuk as the example Akun whose session ends one minute later. */
async function signInShortSession(page: Page, target: string) {
  // The page clock lets the minute pass at once.
  await page.clock.install();
  await page.goto(`/masuk?ke=${encodeURIComponent(target)}`);
  await page.getByLabel("Email atau username", { exact: true }).fill(SHORT_SESSION.email);
  await page.getByLabel("Password", { exact: true }).fill(SHORT_SESSION.password);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(target);
}

async function endSession(page: Page) {
  await expect(expiredDialog(page)).toHaveCount(0);
  await page.clock.fastForward("01:00");
  await expect(expiredDialog(page)).toBeVisible();
}

async function signInAgain(page: Page) {
  await dialogPassword(page).fill(SHORT_SESSION.password);
  await expiredDialog(page).getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(expiredDialog(page)).toHaveCount(0);
}

/** Whether "Sesi berakhir" or its scrim is drawn over the top of `locator`. */
const coveredBySessionEnd = (locator: Locator) =>
  locator.evaluate((element) => {
    // The modal turns pointer events off under it, which hit testing would skip.
    const style = document.createElement("style");
    style.textContent = "* { pointer-events: auto !important; }";
    document.head.append(style);
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + 8);
    style.remove();
    return Boolean(top?.closest(".session-expired-overlay, .session-expired-dialog"));
  });

/** The title of the dialog that holds the keyboard focus. */
const focusedDialog = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.closest('[role="dialog"]')?.querySelector("h2")?.textContent,
  );

test("asks for the password over the page and keeps the unsaved form", async ({ page }) => {
  await signInShortSession(page, "/pengadaan");
  await page.getByRole("button", { name: "Tambah pengadaan", exact: true }).click();
  // Under "Sesi berakhir" the page is hidden from assistive technology, but still there.
  const draft = page.getByRole("dialog", { name: "Tambah pengadaan", includeHidden: true });
  await draft.getByLabel("Nama pengadaan", { exact: true }).fill("Pengadaan belum disimpan");

  await endSession(page);
  const dialog = expiredDialog(page);
  await expect(dialog.getByLabel("Email atau username", { exact: true })).toHaveValue(
    SHORT_SESSION.email,
  );
  await expect(dialog.getByLabel("Email atau username", { exact: true })).not.toBeEditable();
  await expect(dialogPassword(page)).toBeFocused();
  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);

  expect(await coveredBySessionEnd(draft)).toBe(true);

  await page.keyboard.press("Escape");
  await page.mouse.click(4, 4);
  await expect(dialog).toBeVisible();
  await expect(draft.getByLabel("Nama pengadaan", { exact: true })).toHaveValue(
    "Pengadaan belum disimpan",
  );
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press("Tab");
    expect(await focusedDialog(page)).toBe("Sesi berakhir");
  }

  await dialogPassword(page).fill("salah");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText("Email atau password salah.");
  await expect(dialogPassword(page)).toHaveValue("");

  await signInAgain(page);
  const name = draft.getByLabel("Nama pengadaan", { exact: true });
  await expect(name).toHaveValue("Pengadaan belum disimpan");
  // The keyboard comes back to where the Evaluator was typing.
  await expect(name).toBeFocused();
  await expect(page).toHaveURL("/pengadaan");
});

test("asks over a second level page, then Keluar goes to Masuk", async ({ page }) => {
  await signInShortSession(page, "/pengadaan");
  await page.getByRole("button", { name: "Tambah pengadaan", exact: true }).click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Pengadaan sesi");
  await page.getByLabel("Nomor pengadaan", { exact: true }).fill("SESI-TEST");
  await fillProcurementKind(page);
  await page.getByRole("button", { name: "Buat pengadaan", exact: true }).click();
  await page.getByRole("tab", { name: "Link Google Drive", exact: true }).click();
  const link = page.getByRole("textbox", { name: "Link Google Drive", exact: true });
  await link.fill("https://drive.google.com/drive/folders/belum-diperiksa");
  const detail = page.url();

  await endSession(page);
  await signInAgain(page);
  await expect(link).toHaveValue("https://drive.google.com/drive/folders/belum-diperiksa");
  expect(page.url()).toBe(detail);

  // Signing in again started a new short session.
  await endSession(page);
  await expiredDialog(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
  await expect(page).toHaveURL("/masuk");
});

test("covers the open navigation drawer on a phone", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 1024, "The drawer is only below 1024 px.");
  await signInShortSession(page, "/bantuan");
  await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: /navigasi/i });
  await expect(drawer).toBeVisible();

  await endSession(page);
  expect(await coveredBySessionEnd(page.locator(".navigation-drawer"))).toBe(true);
  await expect(dialogPassword(page)).toBeFocused();
  await signInAgain(page);
  await expect(page).toHaveURL("/bantuan");
});
