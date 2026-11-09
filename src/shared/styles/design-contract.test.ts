// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findDesignViolations, readDeclarations } from "../../testing/design-rules";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const tokenStylesheet = "src/shared/styles/tokens.css";
// Add a stylesheet here once its area has moved to the PRISM visual language.
const migratedStylesheets = [
  "src/shared/ui/components.css",
  "src/shared/ui/data-table.css",
  "src/app/layout/shell.css",
  "src/pages/dashboard/dashboard.css",
  "src/pages/procurement/procurement.css",
  "src/pages/settings/settings.css",
  "src/pages/help/help.css",
  "src/modules/historical-prices/presentation/bank.css",
  "src/shared/styles/evaluation.css",
  "src/modules/documents/presentation/owner-estimate/owner-estimate-review.css",
  "src/modules/documents/presentation/offer/offer-review.css",
  "src/shared/styles/price-deviation.css",
  "src/modules/evaluations/presentation/price-tree.css",
  "src/modules/evaluations/presentation/hea-report-dialog.css",
  "src/modules/procurement/presentation/vendors.css",
  "src/modules/documents/presentation/owner-estimate.css",
  "src/modules/documents/presentation/vendor-document-dialog.css",
  "src/modules/documents/presentation/upload/upload-panel.css",
  "src/pages/history/history.css",
  "src/modules/procurement/presentation/procurement.css",
  "src/pages/procurement/work-header.css",
  "src/shared/styles/focus.css",
  "src/modules/documents/presentation/a5-review.css",
  "src/modules/documents/presentation/a5-intake.css",
  "src/modules/documents/presentation/review-leave-dialog.css",
];

const tokens = () =>
  Object.fromEntries(
    readDeclarations(read(tokenStylesheet))
      .filter((entry) => entry.property.startsWith("--") && entry.selector === ":root")
      .map((entry) => [entry.property, entry.value]),
  );

const allStylesheets = () =>
  readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => path.join("src", file));

describe("PRISM design tokens", () => {
  it("provides the approved color roles under PRISM names", () => {
    const values = tokens();
    expect(values["--prism-color-brand"]).toBe("#1c3a70");
    for (const role of [
      "brand-lifted",
      "on-brand",
      "summary",
      "ink",
      "muted",
      "line",
      "surface",
      "canvas",
      "confirmed",
      "confirmed-soft",
      "pending",
      "pending-soft",
      "error",
      "error-soft",
      "info",
      "info-soft",
    ])
      expect(values[`--prism-color-${role}`], role).toMatch(/^#[0-9a-f]{6}$/);
    expect(values["--prism-color-brand-lifted"]).not.toBe(values["--prism-color-brand"]);
    expect(Object.keys(values).every((name) => name.startsWith("--prism-"))).toBe(true);
    expect(read(tokenStylesheet)).not.toMatch(/--sap|horizon|fiori/i);
  });

  it("keeps sharp corners with the pill reserved for status labels", () => {
    expect(tokens()).toMatchObject({
      "--prism-radius-card": "8px",
      "--prism-radius-control": "4px",
      "--prism-radius-pill": "999px",
    });
  });

  it("offers exactly four text sizes in rem, following the browser font size", () => {
    const values = tokens();
    expect(values).toMatchObject({
      "--prism-text-title-size": "1.5rem",
      "--prism-text-title-line": "2rem",
      "--prism-text-title-weight": "600",
      "--prism-text-panel-size": "1rem",
      "--prism-text-panel-line": "1.5rem",
      "--prism-text-panel-weight": "600",
      "--prism-text-body-size": "0.875rem",
      "--prism-text-body-line": "1.25rem",
      "--prism-text-body-weight": "400",
      "--prism-text-caption-size": "0.75rem",
      "--prism-text-caption-line": "1rem",
      "--prism-text-caption-weight": "400",
    });
    expect(Object.keys(values).filter((name) => name.endsWith("-size"))).toHaveLength(4);
    for (const stylesheet of allStylesheets()) {
      const pinned = readDeclarations(read(stylesheet)).filter(
        (entry) => entry.property === "font-size" && /^(html|:root)\b/.test(entry.selector),
      );
      expect(pinned, stylesheet).toEqual([]);
    }
  });

  it("tightens titles and loosens small text", () => {
    const values = tokens();
    const tracking = (role: string) => parseFloat(values[`--prism-text-${role}-tracking`]);
    expect(tracking("title")).toBeLessThan(0);
    expect(tracking("panel")).toBeLessThan(0);
    expect(values["--prism-text-body-tracking"]).toBe("normal");
    expect(tracking("caption")).toBeGreaterThan(0);
  });

  it("gives each role a ready-made text style", () => {
    const declarations = readDeclarations(read(tokenStylesheet));
    for (const role of ["title", "panel", "body", "caption"]) {
      const style = Object.fromEntries(
        declarations
          .filter((entry) => entry.selector === `.prism-text-${role}`)
          .map((entry) => [entry.property, entry.value]),
      );
      expect(style).toEqual({
        "font-size": `var(--prism-text-${role}-size)`,
        "line-height": `var(--prism-text-${role}-line)`,
        "font-weight": `var(--prism-text-${role}-weight)`,
        "letter-spacing": `var(--prism-text-${role}-tracking)`,
      });
    }
  });
});

describe("migrated stylesheets", () => {
  it("define tokens without breaking the design rules", () => {
    expect(findDesignViolations(read(tokenStylesheet), { definesTokens: true })).toEqual([]);
  });

  it.each(migratedStylesheets)("%s follows the design rules", (stylesheet) => {
    expect(findDesignViolations(read(stylesheet))).toEqual([]);
  });
});

describe("application font", () => {
  it("self-hosts Inter from a real web font file", () => {
    const face = readDeclarations(read(tokenStylesheet)).filter(
      (entry) => entry.selector === "@font-face",
    );
    expect(face.find((entry) => entry.property === "font-family")?.value).toBe('"Inter"');
    expect(face.find((entry) => entry.property === "src")?.value).toBe(
      'url("/fonts/InterVariable.woff2") format("woff2")',
    );
    const font = readFileSync(path.join(root, "public/fonts/InterVariable.woff2"));
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(read("index.html")).toContain('href="/fonts/InterVariable.woff2"');
  });

  it("ships the SIL Open Font License beside the font", () => {
    const license = read("public/fonts/Inter-OFL.txt");
    expect(license).toContain("The Inter Project Authors");
    expect(license).toContain("SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007");
  });

  it("no longer uses the previous typeface anywhere in the app", () => {
    for (const file of ["index.html", ...allStylesheets()])
      expect(read(file), file).not.toMatch(/jakarta/i);
  });

  it("names no other typeface in any stylesheet", () => {
    for (const stylesheet of allStylesheets()) {
      const typefaces = readDeclarations(read(stylesheet)).filter(
        (entry) =>
          entry.selector !== "@font-face" &&
          !entry.property.startsWith("--") &&
          /^font(-family)?$/.test(entry.property) &&
          entry.value !== "inherit" &&
          !entry.value.endsWith("var(--prism-font-sans)"),
      );
      expect(typefaces, stylesheet).toEqual([]);
    }
  });

  it("makes Inter the first choice for the whole document", () => {
    expect(tokens()["--prism-font-sans"]).toMatch(/^"Inter",/);
    const documentFont = readDeclarations(read("src/shared/styles/global/foundation.css")).find(
      (entry) => entry.selector === ":root" && entry.property === "font-family",
    );
    expect(documentFont?.value).toBe("var(--prism-font-sans)");
  });
});
