import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const LOGOS = ["Pertamina Patra Niaga", "Universitas Brawijaya", "FILKOM UB", "PRISM"];

const logos = (page: Page) => page.getByRole("list", { name: "Logo", exact: true });

async function openSignIn(page: Page) {
  await page.goto("/masuk");
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Elements on the page whose content is cut off or pushed past the right edge. */
const clippedContent = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const selectors = "h1, label, input, button, p, li";
    return [...document.querySelectorAll<HTMLElement>(selectors)]
      .filter((element) => element.getClientRects().length > 0)
      .filter((element) => {
        const box = element.getBoundingClientRect();
        const cut =
          element.scrollWidth > element.clientWidth + 1 ||
          element.scrollHeight > element.clientHeight + 1;
        return box.right > width + 1 || (cut && !(element instanceof HTMLInputElement));
      })
      .map((element) => element.textContent?.trim() || element.tagName);
  });

test("Masuk shows one card over the building photo with the logos on one row", async ({
  page,
}, testInfo) => {
  await openSignIn(page);

  const form = page.getByRole("region", { name: "Masuk ke PRISM" });
  const tops = await Promise.all(
    LOGOS.map(async (name) => {
      const logo = logos(page).getByRole("img", { name, exact: true });
      await expect(logo).toBeVisible();
      const box = (await logo.boundingBox())!;
      return box.y + box.height / 2;
    }),
  );
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
  const [formBox, logosBox] = await Promise.all([form.boundingBox(), logos(page).boundingBox()]);
  expect(logosBox!.y).toBeGreaterThan(formBox!.y + formBox!.height - 1);
  // The photo is decoration and stays out of the accessibility tree.
  await expect(page.locator(".sign-in-photo")).toHaveAttribute("alt", "");

  await expect(page.getByRole("button", { name: "Masuk", exact: true })).toHaveClass(/primary/);
  await expect(page.locator(".btn.primary")).toHaveCount(1);
  expect(await clippedContent(page)).toEqual([]);

  // Only the desktop layout has an approved golden so far.
  if ((page.viewportSize()?.width ?? 0) >= 1024)
    await expect(page).toHaveScreenshot("masuk-desktop.png", { fullPage: true });
  await page.screenshot({ path: testInfo.outputPath("masuk.png"), fullPage: true });
});

test("Masuk keeps the logo row inside the card on a 320 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openSignIn(page);
  const card = (await page.locator(".sign-in-card").boundingBox())!;
  for (const name of LOGOS) {
    const box = (await logos(page).getByRole("img", { name, exact: true }).boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(card.x);
    expect(box.x + box.width, name).toBeLessThanOrEqual(card.x + card.width);
  }
  expect(await clippedContent(page)).toEqual([]);
});

test("Masuk keeps every part whole with text at 200%", async ({ page }, testInfo) => {
  await openSignIn(page);
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await page.getByRole("button", { name: "Lupa password?" }).click();
  await expect(page.getByText("Hubungi Admin PRISM untuk mengatur ulang password.")).toBeVisible();

  expect(await clippedContent(page)).toEqual([]);
  for (const name of LOGOS)
    await expect(logos(page).getByRole("img", { name, exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("masuk-200.png"), fullPage: true });
});

test("Masuk shows a clear focus ring from the first field in screen order", async ({ page }) => {
  await openSignIn(page);
  const identifier = page.getByLabel("Email atau username", { exact: true });
  await expect(identifier).toBeFocused();

  const outline = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.activeElement!);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
  for (const name of ["Password", "Tampilkan password", "Lupa password?", "Masuk"]) {
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAccessibleName(name);
    expect(await outline()).toEqual({ style: "solid", width: 2 });
  }
});
