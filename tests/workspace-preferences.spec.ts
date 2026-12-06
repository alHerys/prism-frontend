import { test, expect } from "./helpers/session";
import { procurementList } from "./helpers/procurement-list";
import type { Page } from "@playwright/test";
import path from "node:path";
import { JETTY, PIPELINE, reviewPath } from "./helpers/synthetic";
import { fillProcurementKind, pickFungsi } from "./helpers/fungsi";
async function ready(page: Page, route: string) {
  await page.goto(route);
  await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}
async function storeOlderPreferences(page: Page, accent: string) {
  await page.evaluate((value) => {
    localStorage.setItem(
      "prism.ui-preferences.v1",
      JSON.stringify({
        version: 1,
        preferences: {
          // Older Profil data still held a local name, email, role and bio.
          profile: {
            name: "Bayu Pratama",
            email: "bayu@contoh.test",
            role: "Evaluator",
            bio: "Profil lama",
            timeZone: "Europe/London",
          },
          accent: value,
          notifications: { procurement: false, evaluation: true, export: false, publication: true },
        },
      }),
    );
  }, accent);
}
async function profile(page: Page) {
  await ready(page, "/pengaturan");
  await page.getByLabel("Zona waktu").selectOption("Europe/London");
  await page.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profil disimpan.");
}
/** Name and email (or username) of the Akun, shown as text in Profil. */
async function expectAccount(page: Page, name: string, identity: [string, string]) {
  const panel = page.getByRole("tabpanel", { name: "Profil", exact: true });
  await expect(panel.locator("dt")).toHaveText(["Nama lengkap", identity[0]]);
  await expect(panel.locator("dd")).toHaveText([name, identity[1]]);
  await expect(panel.getByRole("textbox")).toHaveCount(0);
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T02:00:00Z"));
});

test("Profil shows the Akun, keeps the time zone, protects drafts and persists UI only", async ({
  page,
}, info) => {
  await ready(page, "/pengaturan");
  await expectAccount(page, "Dewi Anggraini", ["Email", "dewi@contoh.test"]);
  await expect(page.getByText(/Peran|Bio/)).toHaveCount(0);
  await expect(page.locator(".workspace-avatar")).toHaveText("DA");
  await expect(page.locator(".workspace-profile-name")).toHaveText("Dewi Anggraini");
  const timeZone = page.getByLabel("Zona waktu");
  await timeZone.selectOption("Europe/London");
  await expect(page.getByText("Perubahan profil belum disimpan.", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  await page.getByRole("tab", { name: "Profil", exact: true }).click();
  await expect(timeZone).toHaveValue("Europe/London");
  await page.getByRole("heading", { name: "Pengaturan", exact: true }).click();
  await page.keyboard.press("g");
  await page.keyboard.press("h");
  const guard = page.getByRole("dialog", { name: "Perubahan profil belum disimpan" });
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "Tetap di pengaturan" }).click();
  await page.getByRole("button", { name: "Batalkan perubahan" }).click();
  await expect(timeZone).toHaveValue("Asia/Jakarta");
  await timeZone.selectOption("America/New_York");
  await page.getByRole("heading", { name: "Pengaturan", exact: true }).click();
  await page.keyboard.press("g");
  await page.keyboard.press("h");
  await guard.getByRole("button", { name: "Buang dan tinggalkan", exact: true }).click();
  await expect(page).toHaveURL(/\/bantuan$/);
  await ready(page, "/pengaturan");
  await expect(timeZone).toHaveValue("Asia/Jakarta");
  await timeZone.selectOption("Europe/London");
  await page.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profil disimpan.");
  await page.reload();
  await expect(timeZone).toHaveValue("Europe/London");
  await ready(page, "/riwayat");
  await expect(page.locator(".history-table time").first()).toContainText(/GMT/);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("prism.ui-preferences.v1")!),
  );
  expect(Object.keys(stored.preferences).sort()).toEqual(["notifications", "profile"]);
  expect(stored.preferences.profile).toEqual({ timeZone: "Europe/London" });
  await page.screenshot({
    path: info.outputPath("profile-timezone.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("the Admin PRISM sees the username in Profil and the topbar", async ({ page }) => {
  await ready(page, "/pengaturan");
  // This tab was signed in as Dewi; the mock keeps the Akun ID per tab.
  await page.evaluate(() => sessionStorage.setItem("prism.session.v1", "akun-admin"));
  await page.reload();
  await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
  await expectAccount(page, "Admin PRISM Pertamina", ["Username", "Admin PRISM Pertamina"]);
  await expect(page.locator(".workspace-avatar")).toHaveText("AP");
});

test("notification controls affect actual creation while safety errors remain visible", async ({
  page,
  context,
}, info) => {
  await ready(page, "/pengaturan");
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  const switches = page.getByRole("switch");
  await expect(switches).toHaveCount(4);
  for (const control of await switches.all()) {
    await expect(control).toHaveAttribute("aria-checked", "true");
    await control.click();
    await expect(control).toHaveAttribute("aria-checked", "false");
  }
  await ready(page, "/pengadaan");
  await page.getByRole("button", { name: "Tambah pengadaan", exact: true }).click();
  await page.getByLabel("Nama pengadaan", { exact: true }).fill("Uji preferensi notifikasi");
  await fillProcurementKind(page);
  await page.getByRole("button", { name: "Buat pengadaan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Uji preferensi notifikasi", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".toast")).toHaveCount(0);
  // Changing preferences must not make the real created record disappear on SPA navigation.
  await page.getByRole("heading", { name: "Uji preferensi notifikasi", exact: true }).click();
  await page.keyboard.press("g");
  await page.keyboard.press("p");
  await expect(
    procurementList(page).getByRole("button", { name: "Uji preferensi notifikasi", exact: true }),
  ).toBeVisible();
  await ready(
    page,
    await reviewPath(context, JETTY.id, JETTY.vendors.lumut.a5, JETTY.vendors.lumut.id),
  );
  const reviewDrawer = page.getByRole("button", { name: "Periksa nilai", exact: true });
  if (await reviewDrawer.isVisible()) await reviewDrawer.click();
  await page.getByLabel("TKDN jasa (%)").fill("101");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.locator(".review-editor .alert.error")).toHaveText(
    "Persentase harus berupa rasio 0 hingga 1.",
  );
  await expect(page.getByRole("alert")).toContainText("Persentase harus berupa rasio 0 hingga 1.");
  await expect(page.getByLabel("TKDN jasa (%)")).toHaveValue("101");
  await page.screenshot({
    path: info.outputPath("review-safety.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("Settings has only Profil and Notifikasi, and both keep working", async ({ page }) => {
  await profile(page);
  const tabs = page.getByRole("tablist", { name: "Bagian pengaturan" }).getByRole("tab");
  await expect(tabs).toHaveText(["Profil", "Notifikasi"]);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("tabpanel", { name: "Profil", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Notifikasi", exact: true })).toBeVisible();
  const control = page.getByRole("switch", { name: "Pengadaan & vendor", exact: true });
  await control.click();
  await expect(control).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(page.getByLabel("Zona waktu")).toHaveValue("Europe/London");
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  await expect(control).toHaveAttribute("aria-checked", "false");
});

test("older saved colours keep profile and notifications and change no colour", async ({
  page,
}, info) => {
  await ready(page, "/pengadaan");
  const original = await page
    .locator(".badge.success,.badge.warning")
    .evaluateAll((es) =>
      es.map((e) => [
        e.textContent,
        getComputedStyle(e).color,
        getComputedStyle(e).backgroundColor,
      ]),
    );
  for (const accent of ["forest", "ocean", "plum", "ember"]) {
    await storeOlderPreferences(page, accent);
    await ready(page, "/pengaturan");
    await expect(page.getByRole("status")).toHaveText("Pengaturan tersimpan di perangkat ini.");
    // The local name, role and bio are dropped; the Akun that is signed in stays.
    await expectAccount(page, "Dewi Anggraini", ["Email", "dewi@contoh.test"]);
    await expect(page.getByText(/Bayu|Profil lama/)).toHaveCount(0);
    await expect(page.getByLabel("Zona waktu")).toHaveValue("Europe/London");
    await expect(page.locator(".workspace-avatar")).toHaveText("DA");
    const notifications = page.getByRole("tab", { name: "Notifikasi", exact: true });
    await notifications.click();
    await expect(
      page.getByRole("switch", { name: "Pengadaan & vendor", exact: true }),
    ).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("switch", { name: "Ekspor laporan", exact: true })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect
      .poll(() => notifications.evaluate((e) => getComputedStyle(e).color))
      .toBe("rgb(28, 58, 112)");
    await ready(page, "/pengadaan");
    expect(
      await page
        .locator(".badge.success,.badge.warning")
        .evaluateAll((es) =>
          es.map((e) => [
            e.textContent,
            getComputedStyle(e).color,
            getComputedStyle(e).backgroundColor,
          ]),
        ),
    ).toEqual(original);
    await expect(page.locator("html")).not.toHaveAttribute("data-workspace-accent");
  }
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-workspace-accent");
  await page.screenshot({
    path: info.outputPath("older-colour-procurement.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("muted evaluation, export and publication still perform real business actions", async ({
  page,
}) => {
  await ready(page, "/pengaturan");
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  for (const control of await page.getByRole("switch").all()) await control.click();
  await ready(page, "/riwayat");
  // The activity table shows ten rows per page; the count above it covers every activity.
  const total = page.locator(".history-count");
  await expect(total).toHaveText(/^\d+ aktivitas$/);
  const count = parseInt(await total.innerText());
  await ready(page, `/pengadaan/${PIPELINE.id}?tab=hea`);
  // A changed Preferensi makes Simpan evaluate again; unchanged input is not recalculated.
  const goods = page.getByLabel("Preferensi barang (%)");
  await expect(goods).toHaveValue("11");
  await goods.fill("12");
  const evaluate = page.getByRole("button", { name: "Simpan", exact: true });
  await expect(evaluate).toBeEnabled();
  await evaluate.click();
  await expect(evaluate).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Leaderboard HEA", exact: true })).toBeVisible();
  await expect(page.locator(".toast")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor Excel", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^PRISM-.*\.xlsx$/);
  await expect(page.locator(".toast")).toHaveCount(0);
  await page.getByRole("heading", { name: PIPELINE.name, level: 1 }).click();
  await page.keyboard.press("g");
  await page.keyboard.press("r");
  // The Preferensi change, the evaluation and the successful export each publish their own audit
  // event.
  await expect(total).toHaveText(`${count + 4} aktivitas`);
  await expect(page.locator(".history-event").nth(0)).toContainText("Laporan Excel dibuat");
  await expect(page.locator(".history-event").nth(1)).toContainText("Evaluasi HEA selesai");
  await expect(page.locator(".history-event").nth(2)).toContainText(
    "Preferensi pengadaan dikonfirmasi",
  );
  await expect(page.locator(".history-event").nth(3)).toContainText(
    "Preferensi pengadaan diperbarui",
  );
  await ready(page, "/bank");
  await page.getByRole("button", { name: "Tambah dokumen historis", exact: true }).click();
  await page
    .getByLabel("Pilih OE historis")
    .setInputFiles(path.resolve("public/files/OE-Perbaikan-Dermaga.xlsx"));
  await expect(
    page.getByRole("heading", { name: "Review dokumen historis", exact: true }),
  ).toBeVisible();
  await pickFungsi(page);
  await page.getByLabel("Periode").fill("2023");
  await page.getByRole("button", { name: "Simpan metadata", exact: true }).click();
  await expect(
    page.getByText("Metadata tersimpan. Konfirmasi dokumen sebelum publikasi.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await page.getByRole("button", { name: "Publikasikan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review dokumen historis", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Dokumen telah ditambahkan ke Bank Data OE.", { exact: true }),
  ).toHaveCount(0);
});

test("denied browser storage stays usable and reports session-only profile changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    });
  });
  await ready(page, "/pengaturan");
  await expect(page.getByRole("status")).toContainText("tidak dapat dimuat");
  await page.getByLabel("Zona waktu").selectOption("Europe/London");
  await page.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("hanya berlaku selama sesi ini");
  await expect(page.locator(".workspace-avatar")).toHaveText("DA");
  await page.reload();
  await expect(page.getByLabel("Zona waktu")).toHaveValue("Asia/Jakarta");
  await expect(page.locator(".workspace-avatar")).toHaveText("DA");
});

test("Help search intersects topics, preserves search on reset and opens multiple FAQs", async ({
  page,
}, info) => {
  await ready(page, "/bantuan");
  await expect(page.locator(".help-faq-item")).toHaveCount(8);
  await page.getByRole("button", { name: "Dokumen & vendor 2 artikel", exact: true }).click();
  await expect(page.locator(".help-faq-item")).toHaveCount(2);
  await page.getByRole("textbox", { name: "Cari artikel bantuan" }).fill("profil");
  await expect(page.getByText("Artikel belum ditemukan", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tampilkan semua", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Cari artikel bantuan" })).toHaveValue("profil");
  await expect(page.locator(".help-faq-item")).toHaveCount(1);
  await page.getByRole("textbox", { name: "Cari artikel bantuan" }).fill("");
  await page.getByRole("button", { name: "Bagaimana membuat pengadaan?", exact: true }).click();
  await page
    .getByRole("button", { name: "Bagaimana mengatur profil dan notifikasi?", exact: true })
    .click();
  await expect(page.locator('.help-answer[data-open="true"]')).toHaveCount(2);
  await expect(page.locator('.help-answer[data-open="false"]').first()).toHaveAttribute(
    "inert",
    "",
  );
  await expect(page.getByRole("button", { name: "Mulai chat", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Email bantuan", exact: true })).toBeDisabled();
  await page.screenshot({
    path: info.outputPath("help-open.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("General navigation and keyboard shortcuts preserve focus, and Keluar leaves for Masuk", async ({
  page,
}, info) => {
  await profile(page);
  // Pengaturan has no search: the topbar search is only on Bantuan and the shortcut leaves focus.
  await expect(page.locator(".shell-search")).toHaveCount(0);
  await page.getByLabel("Zona waktu").focus();
  await page.keyboard.press("Control+k");
  await expect(page.getByLabel("Zona waktu")).toBeFocused();
  await expect(page).toHaveURL(/\/pengaturan$/);
  // A page with its own search receives the shortcut; typed shortcuts stay text there.
  await page.goto("/riwayat");
  const activitySearch = page.getByRole("textbox", { name: "Cari aktivitas", exact: true });
  await expect(activitySearch).toBeVisible();
  await page.getByRole("heading", { name: "Riwayat & Statistik", exact: true }).click();
  await page.keyboard.press("Control+k");
  await expect(activitySearch).toBeFocused();
  await page.keyboard.type("g h /");
  await expect(page).toHaveURL(/\/riwayat$/);
  await expect(activitySearch).toHaveValue("g h /");
  await page.goto("/pengaturan");
  await page.getByRole("heading", { name: "Pengaturan", exact: true }).click();
  for (const [key, path] of [
    ["d", "/"],
    ["p", "/pengadaan"],
    ["b", "/bank"],
    ["r", "/riwayat"],
    ["s", "/pengaturan"],
    ["h", "/bantuan"],
  ]) {
    await page.keyboard.press("g");
    await page.keyboard.press(key);
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : path + "$"}`));
    await expect(page.getByText("Menyiapkan ruang kerja", { exact: true })).toHaveCount(0);
  }
  // The topbar search appears only on Bantuan, so wait for it before using the shortcut.
  const helpSearch = page.getByRole("textbox", { name: "Cari artikel bantuan" });
  await expect(helpSearch).toBeVisible();
  await page.keyboard.press("/");
  await expect(helpSearch).toBeFocused();
  const narrow = info.project.use.viewport!.width < 1024;
  if (narrow) await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  else {
    await page.getByRole("button", { name: "Ringkas navigasi", exact: true }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Navigasi umum" })
        .getByRole("link", { name: "Pengaturan", exact: true }),
    ).toBeVisible();
  }
  const logout = page.getByRole("button", { name: "Keluar", exact: true });
  await logout.click();
  const dialog = page.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await expect(dialog.getByRole("button", { name: "Tetap di PRISM" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Keluar", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Tetap di PRISM" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Keluar", exact: true })).toBeFocused();
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await expect(page).toHaveURL(/\/bantuan$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    narrow ? page.getByRole("button", { name: "Buka navigasi", exact: true }) : logout,
  ).toBeFocused();
  if (narrow) await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  await logout.click();
  await dialog.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page).toHaveURL(/\/masuk$/);
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Keluar", exact: true })).toHaveCount(0);
  // Back after Keluar opens Masuk again, never the work page.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Masuk ke PRISM", exact: true })).toBeVisible();
  await expect(page.locator(".workspace-avatar")).toHaveCount(0);
});

test("Help text stays readable in every topic state", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const contrasts: number[] = [];
  await ready(page, "/bantuan");
  const topic = page.locator(".help-topic").last();
  for (const state of ["normal", "hover", "selected"]) {
    if (state === "normal") await page.mouse.move(0, 0);
    if (state === "hover") await topic.hover();
    if (state === "selected") await topic.click();
    const ratios = await topic.evaluate((element) => {
      const context = document.createElement("canvas").getContext("2d")!;
      const decode = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data).map((v, i) =>
          i === 3 ? v / 255 : v,
        );
      };
      const over = (foreground: number[], background: number[]) =>
        foreground
          .slice(0, 3)
          .map((v, i) => v * foreground[3] + background[i] * (1 - foreground[3]));
      const luminance = (color: number[]) =>
        color
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a: number[], b: number[]) =>
        (Math.max(luminance(a), luminance(b)) + 0.05) /
        (Math.min(luminance(a), luminance(b)) + 0.05);
      // Both surfaces are solid now: measure against their actual computed background colour.
      const bounds = (surface: Element) => [
        decode(getComputedStyle(surface).backgroundColor).slice(0, 3),
      ];
      const foreground = decode(getComputedStyle(element.querySelector("small")!).color);
      const fill = decode(getComputedStyle(element).backgroundColor);
      const topicRatios = bounds(element.closest(".help-hero")!).map((base) => {
        const background = over(fill, base);
        return ratio(over(foreground, background), background);
      });
      const contact = document.querySelector(".help-contact")!;
      const contactText = decode(getComputedStyle(contact.querySelector("p")!).color);
      return [
        ...topicRatios,
        ...bounds(contact).map((background) => ratio(over(contactText, background), background)),
      ];
    });
    contrasts.push(...ratios);
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  }
  await page.screenshot({
    path: info.outputPath("help-topics.png"),
    fullPage: true,
    animations: "disabled",
  });
  await info.attach("computed-contrast-bounds", {
    body: JSON.stringify(contrasts, null, 2),
    contentType: "application/json",
  });
});

test("breakpoint boundaries have readable forms, contained dialogs and no document overflow", async ({
  page,
}) => {
  for (const width of [375, 639, 640, 768, 1023, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["/pengaturan", "/bantuan"]) {
      await ready(page, route);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
      if (route === "/pengaturan") {
        // Nama lengkap and Email (or the time zone below them) share one row from 640 px.
        const fields = await page
          .locator(".settings-profile-fields .field")
          .evaluateAll((es) =>
            es.map((e) => ({ x: e.getBoundingClientRect().x, w: e.getBoundingClientRect().width })),
          );
        expect(fields.every((e) => e.w > 150)).toBe(true);
        expect(Math.abs(fields[0].x - fields[1].x) < 1).toBe(width < 640);
      }
    }
    if (width < 1024)
      await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Keluar dari PRISM?" });
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
  }
});

test("switch, FAQ and dialog motion have real intermediate states and reduced-motion behavior", async ({
  page,
}) => {
  await ready(page, "/pengaturan");
  await page.getByRole("tab", { name: "Notifikasi", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Notifikasi", exact: true });
  await expect
    .poll(() => panel.evaluate((e) => e.getAnimations().length), { intervals: [5, 10, 20] })
    .toBeGreaterThan(0);
  const panelMotion = await panel.evaluate((e) => {
    const animations = e.getAnimations();
    animations.forEach((a) => {
      a.pause();
      a.currentTime = 100;
    });
    const result = {
      opacity: Number(getComputedStyle(e).opacity),
      duration: getComputedStyle(e).animationDuration,
      easing: getComputedStyle(e).animationTimingFunction,
    };
    animations.forEach((a) => a.play());
    return result;
  });
  expect(panelMotion.opacity).toBeGreaterThan(0.4);
  expect(panelMotion.opacity).toBeLessThan(1);
  expect(panelMotion.duration).toBe("0.2s");
  expect(panelMotion.easing).toBe("cubic-bezier(0.22, 1, 0.36, 1)");
  expect(
    await page
      .getByRole("tab", { name: "Notifikasi", exact: true })
      .evaluate((e) => getComputedStyle(e).transitionTimingFunction),
  ).toBe("cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1)");
  const control = page.getByRole("switch", { name: "Pengadaan & vendor", exact: true });
  await expect
    .poll(() =>
      control.locator("span").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41),
    )
    .toBe(22);
  await control.focus();
  await page.keyboard.press("Space");
  await expect
    .poll(() => control.locator("span").evaluate((e) => e.getAnimations().length), {
      intervals: [5, 10, 20],
    })
    .toBeGreaterThan(0);
  const switchMotion = await control.evaluate((e) => {
    const thumb = e.firstElementChild!;
    const animations = thumb.getAnimations();
    animations.forEach((a) => {
      a.pause();
      a.currentTime = 150;
    });
    const x = new DOMMatrix(getComputedStyle(thumb).transform).m41;
    const duration = getComputedStyle(thumb).transitionDuration;
    animations.forEach((a) => a.play());
    return { x, duration };
  });
  expect(switchMotion.duration).toBe("0.3s");
  expect(switchMotion.x).toBeGreaterThan(0);
  expect(switchMotion.x).toBeLessThan(22);
  await ready(page, "/bantuan");
  const question = page.getByRole("button", { name: "Bagaimana membuat pengadaan?", exact: true });
  await question.focus();
  await page.keyboard.press("Space");
  const answer = page.locator("#help-a-create");
  await expect
    .poll(() => answer.evaluate((e) => e.getAnimations().length), { intervals: [5, 10, 20] })
    .toBeGreaterThan(0);
  const faqMotion = await answer.evaluate((e) => {
    const animations = e.getAnimations();
    animations.forEach((a) => {
      a.pause();
      a.currentTime = 100;
    });
    const opacity = Number(getComputedStyle(e).opacity);
    const timings = animations.map((a) => a.effect!.getTiming().duration);
    animations.forEach((a) => a.play());
    return { opacity, timings };
  });
  expect(faqMotion.timings).toContain(200);
  expect(faqMotion.opacity).toBeGreaterThan(0);
  expect(faqMotion.opacity).toBeLessThan(1);
  await page.keyboard.press("Space");
  await expect(answer).toHaveAttribute("inert", "");
  const narrow = (await page.evaluate(() => innerWidth)) < 1024;
  if (narrow) await page.getByRole("button", { name: "Buka navigasi", exact: true }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Keluar dari PRISM?" });
  expect(await dialog.evaluate((e) => getComputedStyle(e).animationDuration)).toBe("0.35s");
  expect(await dialog.evaluate((e) => getComputedStyle(e).animationTimingFunction)).toBe(
    "cubic-bezier(0.22, 1, 0.36, 1)",
  );
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page, "/bantuan");
  await question.click();
  expect(await answer.evaluate((e) => e.getAnimations().length)).toBe(0);
});

test("static Settings and Help comparisons use stable same-content screenshots", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [route, name] of [
    ["/pengaturan", "settings"],
    ["/bantuan", "help"],
  ]) {
    await ready(page, route);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, animations: "disabled" });
    if (route === "/pengaturan") {
      for (const [tab, file] of [["Notifikasi", "notifications"]]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        await expect(page).toHaveScreenshot(`${file}.png`, {
          fullPage: true,
          animations: "disabled",
        });
      }
    }
  }
});
