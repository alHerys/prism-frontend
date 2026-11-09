import { test, expect } from "@playwright/test";

test("edge toggle and organization footer remain reachable at breakpoint and short-height boundaries", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [1538, 790],
    [1024, 790],
    [1024, 480],
    [1023, 790],
    [985, 842],
    [640, 790],
    [639, 790],
    [390, 844],
    [390, 480],
  ]) {
    await page.setViewportSize({ width, height });
    const mobile = width < 1024;
    if (mobile) await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
    const navigation = mobile
      ? page.getByRole("dialog", { name: "Navigasi ruang kerja" })
      : page.locator(".sidebar");
    await expect(navigation.getByText("UMUM", { exact: true })).toHaveCount(0);
    await expect(navigation.locator(".nav-group-divider")).toHaveCSS("border-top-width", "1px");
    const footerBorder = await navigation
      .locator(".sidebar-organization")
      .evaluate((e) => getComputedStyle(e).borderTopColor);
    await expect(navigation.locator(".nav-group-divider")).toHaveCSS(
      "border-top-color",
      footerBorder,
    );
    if (mobile) {
      const close = navigation.getByRole("button", { name: "Tutup navigasi", exact: true });
      const bounds = await navigation.boundingBox();
      const button = await close.boundingBox();
      const logo = await navigation.locator(".brand").boundingBox();
      expect(Math.abs(button!.x + button!.width / 2 - bounds!.x - bounds!.width)).toBeLessThan(1);
      expect(Math.abs(button!.y + button!.height / 2 - logo!.y - logo!.height / 2)).toBeLessThan(1);
      await expect(close).toHaveCSS("border-radius", "4px");
      await expect(close).toHaveCSS("background-color", "rgb(255, 255, 255)");
      if (width === 985)
        await page.screenshot({ path: info.outputPath("drawer-985.png"), animations: "disabled" });
    }
    await expect(navigation.getByText("PT Pertamina Patra Niaga", { exact: true })).toBeVisible();
    await expect(navigation.getByText("Regional Kalimantan", { exact: true })).toBeVisible();
    await expect(navigation.locator(".sidebar-continuation")).toHaveCount(0);
    await expect(navigation.locator(".sidebar-brand-stripe")).toHaveCount(0);
    const organization = navigation.getByText("Regional Kalimantan", { exact: true });
    await organization.scrollIntoViewIfNeeded();
    await expect(organization).toBeInViewport();
    if (!mobile) {
      const toggle = page.getByRole("button", { name: "Ringkas navigasi", exact: true });
      const bounds = await navigation.boundingBox();
      const button = await toggle.boundingBox();
      expect(Math.abs(button!.x + button!.width / 2 - bounds!.x - bounds!.width)).toBeLessThan(1);
      await navigation.locator(".brand").scrollIntoViewIfNeeded();
      const logo = await navigation.locator(".brand").boundingBox();
      expect(Math.abs(button!.y + button!.height / 2 - logo!.y - logo!.height / 2)).toBeLessThan(1);
      if (height === 790)
        await page.screenshot({
          path: info.outputPath(`sidebar-${width}.png`),
          animations: "disabled",
        });
      await toggle.focus();
      await page.keyboard.press("Enter");
      const expand = page.getByRole("button", { name: "Perluas navigasi", exact: true });
      await expect(expand).toBeFocused();
      await expect(expand).toHaveAttribute("aria-expanded", "false");
      await expect(navigation.locator(".nav-group-divider")).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
      // Let the existing shell width transition finish before capturing its endpoint.
      await expect
        .poll(() =>
          page.locator(".workspace").evaluate((e) => {
            const bounds = e.getBoundingClientRect();
            return (
              Math.abs(bounds.right - innerWidth) < 1 && getComputedStyle(e).marginLeft === "76px"
            );
          }),
        )
        .toBe(true);
      await navigation.locator(".logo-symbol").scrollIntoViewIfNeeded();
      await expect(navigation.locator(".logo-symbol")).toBeInViewport();
      await navigation.locator(".logo-symbol").evaluate((e) => (e as HTMLImageElement).decode());
      if (width === 1538)
        await page.screenshot({
          path: info.outputPath("sidebar-collapsed.png"),
          animations: "disabled",
        });
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
    } else {
      if (width === 390 && height === 844)
        await page.screenshot({
          path: info.outputPath("sidebar-phone.png"),
          animations: "disabled",
        });
      await expect(
        navigation.getByRole("button", { name: "Tutup navigasi", exact: true }),
      ).toBeInViewport();
      await navigation.getByRole("button", { name: "Tutup navigasi", exact: true }).click();
      await expect(page.getByRole("button", { name: "Buka navigasi", exact: true })).toBeFocused();
      await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Buka navigasi", exact: true })).toBeFocused();
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
  await page.setViewportSize({ width: 1538, height: 790 });
  await page
    .getByRole("navigation", { name: "Navigasi utama", exact: true })
    .getByRole("link", { name: "Pengadaan", exact: true })
    .click();
  await expect(page).toHaveURL(/\/pengadaan$/);
});

const firstLevelPages = [
  ["/", "Dashboard"],
  ["/pengadaan", "Pengadaan"],
  ["/bank", "Bank Data OE"],
  ["/riwayat", "Riwayat & Statistik"],
  ["/pengaturan", "Pengaturan"],
  ["/bantuan", "Bantuan"],
  ["/tidak-ada", "Halaman tidak ditemukan"],
] as const;
const primaryAction: Record<(typeof firstLevelPages)[number][0], string[]> = {
  "/": ["Tambah pengadaan"],
  "/pengadaan": ["Tambah pengadaan"],
  "/bank": ["Buat estimasi"],
  "/riwayat": [],
  "/pengaturan": ["Simpan perubahan"],
  "/bantuan": [],
  "/tidak-ada": [],
};
const brand = "rgb(28, 58, 112)";
const brandLifted = "rgb(42, 74, 133)";
const white = "rgb(255, 255, 255)";

test("first-level pages share the solid sidebar, white topbar and one primary action", async ({
  page,
}) => {
  const logoRequests: string[] = [];
  page.on("request", (request) => {
    if (/prism[_-][\w-]*\.svg/i.test(request.url())) logoRequests.push(request.url());
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  for (const [url, title] of firstLevelPages) {
    await page.goto(url);
    const heading = page.getByRole("heading", { level: 1, name: title, exact: true });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("font-size", "24px");
    await expect(heading).toHaveCSS("line-height", "32px");
    await expect(heading).toHaveCSS("font-weight", "600");

    const sidebar = page.locator(".sidebar");
    await expect(sidebar).toHaveCSS("background-color", brand);
    await expect(sidebar).toHaveCSS("border-radius", "0px");
    expect((await sidebar.boundingBox())!.x).toBe(0);

    const topbar = page.locator(".topbar");
    await expect(topbar).toHaveCSS("background-color", white);
    const profile = (await page
      .getByRole("link", { name: "Buka profil ruang kerja" })
      .boundingBox())!;
    if (url === "/pengadaan") {
      await expect(page.getByRole("search")).toHaveCount(0);
    } else {
      const search = (await page.getByRole("search").boundingBox())!;
      expect(search.x + search.width).toBeLessThan(profile.x);
    }

    const logo = sidebar.getByRole("img", { name: "PRISM" }).first();
    await expect(logo).toHaveAttribute("src", "/prism-white-expand.svg");
    await expect
      .poll(() => logo.evaluate((e) => (e as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    expect(await logo.evaluate((e) => getComputedStyle(e).clipPath)).toContain("polygon");

    const logout = sidebar.getByRole("button", { name: "Keluar", exact: true });
    const help = (await sidebar.getByRole("link", { name: "Bantuan", exact: true }).boundingBox())!;
    const logoutBounds = (await logout.boundingBox())!;
    expect(logoutBounds.y).toBeGreaterThan(help.y);
    expect(logoutBounds.y + logoutBounds.height).toBeGreaterThan(768 * 0.75);

    await expect(page.locator(".btn.primary:visible")).toHaveText(primaryAction[url]);
    if (url === "/" || url === "/pengadaan" || url === "/bank") {
      const action = (await page.locator("#page-header-actions .btn").boundingBox())!;
      const titleBounds = (await heading.boundingBox())!;
      expect(action.x).toBeGreaterThan(titleBounds.x);
      expect(action.y).toBeLessThan(titleBounds.y + titleBounds.height);
    }
  }
  expect(logoRequests.some((url) => url.endsWith("/prism-white-expand.svg"))).toBe(true);
  expect(logoRequests.filter((url) => /prism_(expand|shrink)\.svg$/.test(url))).toEqual([]);
});

test("the active menu is a subtle lift and collapsing shows the white symbol", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/pengadaan");
  const menu = page.getByRole("navigation", { name: "Navigasi utama", exact: true });
  const active = menu.getByRole("link", { name: "Pengadaan", exact: true });
  const inactive = menu.getByRole("link", { name: "Bank Data OE", exact: true });
  await expect(active).toHaveAttribute("aria-current", "page");
  await expect(active).toHaveCSS("background-color", brandLifted);
  await expect(active).toHaveCSS("color", white);
  await expect(inactive).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(inactive).toHaveCSS("color", white);
  await inactive.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(inactive).toHaveCSS("outline-color", white);

  await page.getByRole("button", { name: "Ringkas navigasi", exact: true }).click();
  const symbol = page.locator(".sidebar .logo-symbol");
  await expect(symbol).toBeVisible();
  await expect(symbol).toHaveAttribute("src", "/prism-white-shrink.svg");
  await expect(page.locator(".sidebar .logo-full")).toBeHidden();
  await expect
    .poll(() => symbol.evaluate((e) => (e as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

test("the phone drawer carries the same brand navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Navigasi ruang kerja" });
  await expect(drawer).toHaveCSS("background-color", brand);
  await expect(drawer.locator(".logo-full")).toHaveAttribute("src", "/prism-white-expand.svg");
  await expect(drawer.getByRole("link", { name: "Dashboard", exact: true })).toHaveCSS(
    "background-color",
    brandLifted,
  );
  await expect(drawer.getByRole("button", { name: "Keluar", exact: true })).toBeVisible();
  const close = (await drawer.getByRole("button", { name: "Tutup navigasi" }).boundingBox())!;
  expect(close.width).toBe(36);
  await page.keyboard.press("Escape");
  await page.goto("/tidak-ada");
  await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  await expect(drawer.getByRole("link", { name: "PRISM Dashboard" })).toBeFocused();
});

test("the skip link appears on keyboard focus and moves to the main content", async ({ page }) => {
  await page.goto("/pengadaan");
  await expect(page.getByRole("heading", { name: "Pengadaan", exact: true })).toBeVisible();
  const skip = page.getByRole("link", { name: "Lewati navigasi", exact: true });
  await expect(skip).not.toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
