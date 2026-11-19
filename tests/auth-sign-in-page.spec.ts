import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const PARTNERS = ["Pertamina Patra Niaga", "Universitas Brawijaya", "FILKOM UB"];

const panel = (page: Page) => page.getByTestId("sign-in-panel");
const partners = (page: Page) => page.getByRole("list", { name: "Pihak yang terlibat" });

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

test("Masuk shows the PRISM panel beside the form on a wide screen and only the form below 1024 px", async ({
  page,
}, testInfo) => {
  await openSignIn(page);
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;

  if (wide) {
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByRole("img", { name: "PRISM" })).toBeVisible();
    const [panelBox, formBox] = await Promise.all([
      panel(page).boundingBox(),
      page.getByRole("region", { name: "Masuk ke PRISM" }).boundingBox(),
    ]);
    expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(formBox!.x);
    // Only the wide layout has an approved golden so far.
    await expect(page).toHaveScreenshot("masuk-desktop.png", { fullPage: true });
  } else {
    await expect(panel(page)).toBeHidden();
  }

  for (const name of PARTNERS)
    await expect(partners(page).getByRole("img", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Masuk", exact: true })).toHaveClass(/primary/);
  await expect(page.locator(".btn.primary")).toHaveCount(1);
  expect(await clippedContent(page)).toEqual([]);

  await page.screenshot({ path: testInfo.outputPath("masuk.png"), fullPage: true });
});

test("Masuk keeps every part whole with text at 200%", async ({ page }, testInfo) => {
  await openSignIn(page);
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await page.getByRole("button", { name: "Lupa password?" }).click();
  await expect(page.getByText("Hubungi Admin PRISM untuk mengatur ulang password.")).toBeVisible();

  expect(await clippedContent(page)).toEqual([]);
  for (const name of PARTNERS)
    await expect(partners(page).getByRole("img", { name, exact: true })).toBeVisible();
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
