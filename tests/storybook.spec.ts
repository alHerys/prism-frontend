import { test, expect } from "@playwright/test";
import type { Locator } from "@playwright/test";

test("ten production component stories render and interactive examples work", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const story = async (name: string) => {
    await page.goto(`/iframe.html?id=prism-komponen--${name}&viewMode=story`);
    await expect(page.locator("#storybook-root")).not.toBeEmpty();
    await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  };
  await story("tombol");
  await expect(page.getByRole("button", { name: "Konfirmasi", exact: true })).toBeDisabled();
  await story("status");
  await expect(page.getByText("Terkonfirmasi", { exact: true })).toBeVisible();
  const tones = [];
  for (const name of ["Terkonfirmasi", "Perlu ditinjau", "Pembacaan gagal", "Menunggu evaluasi"]) {
    const tone = await page.getByText(name, { exact: true }).evaluate((element) => {
      const css = getComputedStyle(element);
      const luminance = (color: string) => {
        const channels = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number)
          .map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const foreground = luminance(css.color);
      const background = luminance(css.backgroundColor);
      return {
        color: css.color,
        background: css.backgroundColor,
        contrast:
          (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      };
    });
    expect(tone.contrast, `Readable semantic status: ${name}`).toBeGreaterThanOrEqual(4.5);
    tones.push(tone);
  }
  expect(new Set(tones.map((tone) => tone.color)).size).toBe(4);
  expect(new Set(tones.map((tone) => tone.background)).size).toBe(4);
  await story("formulir");
  await page.getByRole("combobox", { name: "Fungsi", exact: true }).click();
  await page.getByRole("option", { name: "Operasi Terminal BBM Balikpapan", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Fungsi", exact: true })).toHaveText(
    "Operasi Terminal BBM Balikpapan",
  );
  await expect(page.getByLabel("Nama vendor", { exact: true })).toBeDisabled();
  await story("tab");
  await page.getByRole("tab", { name: "Dokumen", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Dokumen", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "HEA & Leaderboard", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Persiapan HEA", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Harga Timpang", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pasangan item", exact: true })).toBeVisible();
  await story("tabel-dan-filter");
  await expect(page.locator("#storybook-root tbody tr")).toHaveCount(10);
  await page.getByRole("button", { name: "Selanjutnya", exact: true }).click();
  await expect(page.locator("#storybook-root tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Sebelumnya", exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  if (process.env.PRISM_VISUAL_CAPTURE === "1") {
    await expect(page).toHaveScreenshot("prism-storybook-long-table.png", { fullPage: true });
  }
  await page.getByRole("textbox", { name: "Cari pengadaan", exact: true }).fill("fasilitas 12");
  await expect(page.locator("#storybook-root tbody tr")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Status dokumen" }).click();
  await page.getByRole("option", { name: "Terkonfirmasi", exact: true }).click();
  await expect(page.getByText("Belum ada baris.", { exact: true })).toBeVisible();
  await story("unggah");
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "story.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("independent story input"),
    });
  await expect(page.getByRole("status").filter({ hasText: "Berkas dipilih:" })).toHaveText(
    "Berkas dipilih: story.pdf",
  );
  await story("progres");
  await expect(page.getByRole("navigation", { name: "Progres evaluasi", exact: true })).toHaveCount(
    3,
  );
  await expect(page.locator("#storybook-root .step:last-child")).toHaveText([
    /Hasil/,
    /Hasil/,
    /Hasil/,
  ]);
  await story("dialog");
  await page.getByRole("button", { name: "Konfirmasi dokumen", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Konfirmasi data dokumen" })).toBeVisible();
  await page.keyboard.press("Tab");
  expect(
    await page.getByRole("dialog").evaluate((element) => element.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Konfirmasi dokumen", exact: true })).toBeFocused();
  await story("bukti-sumber");
  await expect(page.getByRole("heading", { name: "Jejak sumber", exact: true })).toBeVisible();
  await story("kosong-dan-gagal");
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await expect(page.getByText("Memeriksa ulang dokumen…", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  await info.attach("Storybook coverage", {
    body: "10 stories; Select, Tabs, long table filter, upload, dialog focus/Escape and retry interactions verified.",
    contentType: "text/plain",
  });
});

const brand = "rgb(28, 58, 112)";
const brandDeep = "rgb(21, 44, 86)";
const errorColor = "rgb(180, 35, 24)";
const canvas = "rgb(244, 246, 249)";

test("base components use the PRISM shapes, density and interaction states", async ({ page }) => {
  const story = async (name: string) => {
    await page.goto(`/iframe.html?id=prism-komponen--${name}&viewMode=story`);
    await expect(page.locator("#storybook-root")).not.toBeEmpty();
    await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
  };
  const expectFloating = async (surface: Locator, radius: string) => {
    await expect(surface).toHaveCSS("border-radius", radius);
    await expect(surface).not.toHaveCSS("box-shadow", "none");
  };
  const expectFlat = async (surface: Locator, radius: string) => {
    await expect(surface).toHaveCSS("border-radius", radius);
    await expect(surface).toHaveCSS("box-shadow", "none");
    await expect(surface).toHaveCSS("background-image", "none");
  };
  const expectFocusRing = async (control: Locator) => {
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS("outline-style", "solid");
    await expect(control).toHaveCSS("outline-width", "2px");
    await expect(control).toHaveCSS("outline-color", brand);
  };

  await story("tombol");
  const primary = page.locator(".btn.primary:enabled");
  await expectFlat(primary, "4px");
  await expect(primary).toHaveCSS("background-color", brand);
  await primary.hover();
  await expect(primary).toHaveCSS("background-color", brandDeep);
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  await expectFocusRing(primary);
  await expectFlat(page.getByRole("button", { name: "Simpan perubahan", exact: true }), "4px");
  const disabled = page.getByRole("button", { name: "Konfirmasi", exact: true });
  await expect(disabled).toHaveCSS("opacity", "0.5");
  await expect(disabled).toHaveCSS("cursor", "not-allowed");

  await story("status");
  for (const label of ["Terkonfirmasi", "Perlu ditinjau", "Pembacaan gagal", "Belum lengkap"]) {
    const badge = page.getByText(label, { exact: true });
    await expect(badge).toHaveCSS("border-radius", "999px");
    await expect(badge).toHaveCSS("font-size", "12px");
  }

  await story("formulir");
  const title = page.getByLabel("Judul pengadaan", { exact: true });
  await expectFlat(title, "4px");
  await title.focus();
  await expectFocusRing(title);
  const invalid = page.getByLabel("Periode", { exact: true });
  await expect(invalid).toHaveCSS("border-color", errorColor);
  await invalid.hover();
  await expect(invalid).toHaveCSS("border-color", errorColor);
  await expect(page.getByLabel("Nama vendor", { exact: true })).toHaveCSS(
    "background-color",
    canvas,
  );
  const amount = page.getByLabel("Nilai penawaran", { exact: true });
  await expect(amount).toHaveValue("1.400.000.000");
  await expect(amount).toHaveCSS("font-variant-numeric", "tabular-nums");
  const select = page.getByRole("combobox", { name: "Fungsi", exact: true });
  await expectFlat(select, "4px");
  await select.click();
  await expectFloating(page.getByRole("listbox"), "4px");
  await page.keyboard.press("Escape");

  await story("tab");
  const activeTab = page.getByRole("tab", { name: "Dokumen", exact: true });
  await expect(activeTab).toHaveCSS("color", brand);
  await expect(activeTab).toHaveCSS("border-bottom-color", brand);
  await expect(activeTab).toHaveCSS("border-bottom-width", "2px");
  await expectFlat(activeTab, "0px");
  await activeTab.hover();
  await expect(activeTab).toHaveCSS("color", brand);
  await activeTab.focus();
  await page.keyboard.press("ArrowRight");
  await expectFocusRing(page.getByRole("tab", { name: "HEA & Leaderboard", exact: true }));

  await story("tabel-dan-filter");
  await expectFlat(page.locator(".panel"), "8px");
  const search = page.getByRole("textbox", { name: "Cari pengadaan", exact: true });
  await search.focus();
  await expect(search).toHaveCSS("outline-style", "none");
  await expect(page.locator(".search")).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".search")).toHaveCSS("outline-color", brand);
  await expect(page.getByLabel("Halaman 1 dari 2", { exact: true })).toHaveCSS(
    "border-radius",
    "4px",
  );
  await page.getByRole("button", { name: "Filter dan urutkan Contoh pengadaan" }).click();
  await expectFloating(page.getByRole("dialog"), "4px");

  await story("tabel-rupiah");
  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(3);
  const heights = await rows.evaluateAll((all) =>
    all.map((row) => row.getBoundingClientRect().height),
  );
  for (const height of heights) {
    expect(height).toBeGreaterThanOrEqual(43);
    expect(height).toBeLessThanOrEqual(46);
  }
  const amounts = page.getByRole("table").locator("tbody td:nth-child(2)");
  await expect(amounts.first()).toHaveCSS("font-variant-numeric", "tabular-nums");
  const edges = await amounts.evaluateAll((cells) =>
    cells.map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return Math.round(range.getBoundingClientRect().right);
    }),
  );
  expect(new Set(edges).size).toBe(1);

  await story("unggah");
  await expectFlat(page.locator(".upload-zone").first(), "8px");

  await story("progres");
  await expect(page.locator(".step i").first()).toHaveCSS("border-radius", "4px");

  await story("dialog");
  await page.getByRole("button", { name: "Konfirmasi dokumen", exact: true }).click();
  await expectFloating(page.getByRole("dialog"), "8px");
  await page.keyboard.press("Escape");

  await story("kosong-dan-gagal");
  await expectFlat(page.locator(".error-state").first(), "8px");

  await story("tooltip");
  await page.getByRole("button", { name: "Ekspor", exact: true }).hover();
  const hint = page.locator(".hint-content");
  await expectFloating(hint, "4px");
  await expect(hint).toHaveCSS("font-size", "12px");

  await story("pemberitahuan");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expectFloating(page.getByRole("status"), "4px");
  await page.getByRole("button", { name: "Gagal", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCSS("background-color", errorColor);

  for (const name of [
    "tombol",
    "status",
    "formulir",
    "tab",
    "tabel-dan-filter",
    "tabel-rupiah",
    "unggah",
    "progres",
    "dialog",
    "kosong-dan-gagal",
    "tooltip",
    "pemberitahuan",
  ]) {
    await story(name);
    const outliers = await page.locator("#storybook-root *").evaluateAll((all) =>
      all.flatMap((element) => {
        const css = getComputedStyle(element);
        const tooSmall = !!element.textContent?.trim() && parseFloat(css.fontSize) < 12;
        const pill = css.borderTopLeftRadius === "999px" && !element.matches(".badge");
        return tooSmall || pill || css.backgroundImage.includes("gradient")
          ? [element.outerHTML.slice(0, 120)]
          : [];
      }),
    );
    expect(outliers, name).toEqual([]);
  }
});
