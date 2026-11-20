import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { examplePassword, openInApp, signInOnMasuk, signOut } from "./helpers/session";
import { TANK } from "./helpers/synthetic";

const identifierField = (page: Page) => page.getByLabel("Email atau username", { exact: true });
const passwordField = (page: Page) => page.getByLabel("Password", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Masuk", exact: true });
const signInError = (page: Page) => page.locator(".sign-in-form").getByRole("alert");
const profileLink = (page: Page) => page.getByRole("link", { name: "Buka profil ruang kerja" });
/** The topbar of the work pages, on every screen size. */
const workspace = profileLink;

async function openMasuk(page: Page, address = "/masuk") {
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
}

test("a member signs in with their email and the Admin PRISM with the username", async ({
  page,
}) => {
  await openMasuk(page);
  await expect(identifierField(page)).toBeFocused();
  // Letter case and surrounding spaces do not matter.
  await signInOnMasuk(page, "  DEWI@contoh.test ", examplePassword("dewi@contoh.test"));
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Dewi");
  await expect(profileLink(page)).toContainText("Dewi Anggraini");

  // A reload keeps the tab signed in; a new tab must sign in again.
  await page.reload();
  await expect(profileLink(page)).toContainText("Dewi Anggraini");
  const otherTab = await page.context().newPage();
  await otherTab.goto("/riwayat");
  await expect(otherTab).toHaveURL("/masuk?ke=%2Friwayat");
  await otherTab.close();

  await signOut(page);
  await signInOnMasuk(page, "admin prism pertamina", examplePassword("Admin PRISM Pertamina"));
  await expect(profileLink(page)).toContainText("Admin PRISM Pertamina");
  await profileLink(page).click();
  const account = page.locator(".settings-account");
  await expect(account).toContainText("Nama lengkapAdmin PRISM Pertamina");
  await expect(account).toContainText("UsernameAdmin PRISM Pertamina");
  await expect(account).not.toContainText("Email");
});

test("Masuk tells each failure in its own words", async ({ page }) => {
  await page.clock.install();
  await openMasuk(page);

  await submit(page).click();
  await expect(page.getByText("Isi email.", { exact: true })).toBeVisible();
  await expect(identifierField(page)).toBeFocused();
  await identifierField(page).fill("dewi@contoh.test");
  await expect(page.getByText("Isi email.", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Isi password.", { exact: true })).toBeVisible();
  await expect(passwordField(page)).toBeFocused();

  // A wrong password keeps the email and empties the password.
  await passwordField(page).fill("salah");
  await page.keyboard.press("Enter");
  await expect(signInError(page)).toHaveText("Email atau password salah.");
  await expect(identifierField(page)).toHaveValue("dewi@contoh.test");
  await expect(passwordField(page)).toHaveValue("");
  await expect(passwordField(page)).toBeFocused();
  // Changing a field clears the old message.
  await passwordField(page).fill("s");
  await expect(signInError(page)).toHaveCount(0);

  // An unknown address gets the same message as a wrong password.
  await signInOnMasuk(page, "tidak-ada@contoh.test", "apa saja");
  await expect(signInError(page)).toHaveText("Email atau password salah.");

  const cases = [
    ["terkunci@contoh.test", "apa saja", "Terlalu banyak percobaan. Coba lagi dalam 5 menit."],
    [
      "putus@contoh.test",
      "apa saja",
      "PRISM tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.",
    ],
    ["nonaktif@contoh.test", "salah", "Email atau password salah."],
    [
      "nonaktif@contoh.test",
      examplePassword("nonaktif@contoh.test"),
      "Akun ini sudah nonaktif. Hubungi Admin PRISM.",
    ],
  ] as const;
  for (const [identifier, password, message] of cases) {
    await signInOnMasuk(page, identifier, password);
    await expect(signInError(page), identifier).toHaveText(message);
  }

  // A slow answer keeps the button busy, so it cannot be sent twice.
  await signInOnMasuk(page, "lambat@contoh.test");
  await expect(submit(page)).toBeDisabled();
  await expect(submit(page)).toHaveAttribute("aria-busy", "true");
  await page.clock.fastForward(6000);
  await expect(workspace(page)).toBeVisible();
  await expect(profileLink(page)).toContainText("Akun Lambat");
});

test("Lupa password? tells the Evaluator to ask the Admin PRISM", async ({ page }) => {
  await openMasuk(page);
  const forgot = page.getByRole("button", { name: "Lupa password?", exact: true });
  const help = page.getByText("Hubungi Admin PRISM untuk mengatur ulang password.");
  await expect(help).toHaveCount(0);
  await forgot.click();
  await expect(forgot).toHaveAttribute("aria-expanded", "true");
  await expect(help).toBeVisible();
  await forgot.click();
  await expect(help).toHaveCount(0);
});

test("Masuk comes back to the address opened before, but only inside PRISM", async ({ page }) => {
  const detail = `/pengadaan/${TANK.id}?tab=hea`;
  await page.goto(detail);
  await expect(page).toHaveURL(`/masuk?ke=${encodeURIComponent(detail)}`);
  await signInOnMasuk(page, "sari@contoh.test");
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("heading", { name: TANK.name, level: 1 })).toBeVisible();

  // Signed in, Masuk goes straight to the Dashboard.
  await page.goto("/masuk");
  await expect(page).toHaveURL("/");
  await expect(workspace(page)).toBeVisible();

  await signOut(page);
  for (const outside of [
    "//contoh.test/masuk",
    "https://contoh.test/",
    "/\\contoh.test",
    "/\t/contoh.test",
  ]) {
    await openMasuk(page, `/masuk?ke=${encodeURIComponent(outside)}`);
    await signInOnMasuk(page, "sari@contoh.test");
    await expect(page, outside).toHaveURL("/");
    await signOut(page);
  }
});

test("Keluar asks first, then the back button opens no work page", async ({ page }) => {
  await openMasuk(page);
  await signInOnMasuk(page, "bayu@contoh.test");
  await expect(page).toHaveURL("/");
  await openInApp(page, "/riwayat");

  const drawerButton = page.getByRole("button", { name: "Buka navigasi", exact: true });
  if (await drawerButton.isVisible()) await drawerButton.click();
  await page
    .getByRole("navigation", { name: "Navigasi umum" })
    .getByRole("button", { name: "Keluar", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await expect(dialog).not.toContainText("belum tersedia");
  await dialog.getByRole("button", { name: "Tetap di PRISM", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/riwayat");

  await page.keyboard.press("Escape");
  await signOut(page);
  await expect(page).toHaveURL("/masuk");
  // Back leads to the Dashboard address, which only opens Masuk again.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
  await expect(page).toHaveURL("/masuk");
  await expect(workspace(page)).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Aktivitas" })).toHaveCount(0);
});

test("an Akun deactivated while working goes to Masuk with the reason", async ({ page }) => {
  // The page clock lets the minute pass at once.
  await page.clock.install();
  await openMasuk(page, "/masuk?ke=%2Fpengadaan");
  await signInOnMasuk(page, "dinonaktifkan@contoh.test");
  await expect(page).toHaveURL("/pengadaan");
  await expect(profileLink(page)).toContainText("Akun Dinonaktifkan");

  await page.clock.fastForward("01:00");
  await expect(page).toHaveURL("/masuk");
  await expect(signInError(page)).toHaveText("Akun ini sudah nonaktif. Hubungi Admin PRISM.");
  await expect(page.getByRole("dialog", { name: "Sesi berakhir" })).toHaveCount(0);
  await expect(workspace(page)).toHaveCount(0);

  // The Akun stays inactive.
  await signInOnMasuk(page, "dinonaktifkan@contoh.test");
  await expect(signInError(page)).toHaveText("Akun ini sudah nonaktif. Hubungi Admin PRISM.");
  await signInOnMasuk(page, "dewi@contoh.test");
  await expect(page).toHaveURL("/");
});
