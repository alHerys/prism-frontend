// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findDesignViolations, readDeclarations } from "../../testing/design-rules";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const tokenStylesheet = "src/shared/styles/tokens.css";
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

// The only gradients the design rules allow: the Bantuan welcome card and its line pattern.
const approvedGradients: Record<string, string[]> = {
  "src/pages/help/help.css": [".help-hero", ".help-hero::before"],
};

describe("stylesheets", () => {
  it("define tokens without breaking the design rules", () => {
    expect(findDesignViolations(read(tokenStylesheet), { definesTokens: true })).toEqual([]);
  });

  it.each(allStylesheets().filter((file) => file !== tokenStylesheet))(
    "%s follows the design rules",
    (stylesheet) => {
      expect(
        findDesignViolations(read(stylesheet), { allowGradientIn: approvedGradients[stylesheet] }),
      ).toEqual([]);
    },
  );

  it("allows a gradient only on the Bantuan welcome card", () => {
    expect(Object.keys(approvedGradients)).toEqual(["src/pages/help/help.css"]);
    const help = read("src/pages/help/help.css");
    const allowed = approvedGradients["src/pages/help/help.css"];
    // The card itself is fine ...
    expect(findDesignViolations(help, { allowGradientIn: allowed })).toEqual([]);
    // ... but not without the exception, and not for any other selector, in this file or another.
    expect(findDesignViolations(help).some((violation) => violation.rule === "gradient")).toBe(
      true,
    );
    const other = `${help}\n.help-contact { background: linear-gradient(var(--prism-color-brand), var(--prism-color-brand-deep)); }\n`;
    const found = findDesignViolations(other, { allowGradientIn: allowed });
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found.map((violation) => violation.selector))).toEqual(
      new Set([".help-contact"]),
    );
    expect(found.map((violation) => violation.rule)).toContain("gradient");
    for (const file of allStylesheets().filter((name) => !(name in approvedGradients)))
      expect(
        findDesignViolations(
          ".help-hero { background: linear-gradient(120deg, var(--prism-color-brand), var(--prism-color-brand-deep)); }",
        ).map((violation) => violation.rule),
        file,
      ).toContain("gradient");
  });

  it("covers every stylesheet in the app", () => {
    expect(allStylesheets().length).toBeGreaterThan(30);
  });

  it("carries no name from the previous visual language", () => {
    for (const file of ["index.html", "package.json", ...allStylesheets()])
      expect(read(file), file).not.toMatch(/fernly|ocean-default/i);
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
