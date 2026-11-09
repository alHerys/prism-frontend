// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findDesignViolations, readDeclarations } from "./design-rules";

function rules(css: string) {
  return findDesignViolations(css).map((violation) => violation.rule);
}

describe("design rules for a migrated stylesheet", () => {
  it("accepts a stylesheet that only uses PRISM tokens", () => {
    expect(
      findDesignViolations(`
        /* #123456 and linear-gradient in a comment do not count. */
        .panel {
          color: var(--prism-color-ink);
          background: var(--prism-color-surface);
          border: 1px solid var(--prism-color-line);
          border-radius: var(--prism-radius-card);
          font-size: var(--prism-text-panel-size);
        }
        @media (max-width: 640px) {
          .control { border-radius: var(--prism-radius-control); background: transparent; }
          .icon { fill: currentColor; font-size: inherit; }
        }
        .status-label { border-radius: var(--prism-radius-pill); }
        .mask { background: url("/mark.svg#shape") no-repeat center; border-radius: 0; }
      `),
    ).toEqual([]);
  });

  it.each([
    ["a pixel size", ".a { font-size: 13px; }"],
    ["a size below the scale", ".a { font-size: 0.6875rem; }"],
    ["a size from the old tokens", ".a { font-size: var(--text-small); }"],
    ["a size inside the font shorthand", '.a { font: 12px "Inter", sans-serif; }'],
  ])("rejects %s", (_name, css) => {
    expect(rules(css)).toEqual(["font-size"]);
  });

  it.each([
    ["a hex color", ".a { color: #1c3a70; }"],
    ["an rgb color in a shadow", ".a { box-shadow: 0 1px 2px rgb(0 0 0 / 20%); }"],
    ["a named color", ".a { background: white; }"],
    ["a named border color", ".a { border: 1px solid red; }"],
    ["a mixed color", ".a { color: color-mix(in srgb, var(--prism-color-ink), transparent); }"],
    ["a token outside PRISM", ".a { color: var(--accent); }"],
    ["a literal token fallback", ".a { color: var(--prism-color-ink, #000); }"],
    ["a literal color in a local variable", ".a { --local: #fff; }"],
    ["a named color in a text shadow", ".a { text-shadow: 0 1px red; }"],
    ["a named color in a text decoration", ".a { text-decoration: underline red; }"],
    ["a token outside PRISM as an image", ".a { background-image: var(--accent); }"],
    ["a token outside PRISM in an SVG stop", ".a { stop-color: var(--accent); }"],
    ["a named color in a filter", ".a { filter: drop-shadow(0 0 2px red); }"],
  ])("rejects %s", (_name, css) => {
    expect(rules(css)).toEqual(["color"]);
  });

  it.each([
    ["a linear gradient", ".a { background-image: linear-gradient(red 0 50%, blue 50%); }"],
    ["a repeating gradient", ".a { background: repeating-radial-gradient(circle, transparent); }"],
    ["a conic gradient in a mask", ".a { mask: conic-gradient(transparent, transparent); }"],
  ])("rejects %s", (_name, css) => {
    expect(rules(css)).toContain("gradient");
  });

  it.each([
    ["a pixel radius", ".a { border-radius: 26px; }"],
    ["a corner radius", ".a { border-top-left-radius: 6px; }"],
    ["a token outside PRISM", ".a { border-radius: var(--radius-lg); }"],
    ["a pill outside status labels", ".btn { border-radius: var(--prism-radius-pill); }"],
  ])("rejects %s", (_name, css) => {
    expect(rules(css)).toEqual(["radius"]);
  });

  it("does not mistake background and outline keywords for colors", () => {
    expect(
      findDesignViolations(`
        .a { background: transparent repeat-x fixed padding-box; }
        .b { outline: 2px auto currentColor; border: 1px groove transparent; }
      `),
    ).toEqual([]);
  });

  it("accepts approved values marked important and color-free effects", () => {
    expect(
      findDesignViolations(`
        .a {
          color: var(--prism-color-ink) !important;
          border-radius: var(--prism-radius-card) !important;
          font-size: var(--prism-text-body-size) !important;
          text-decoration: underline dotted currentColor;
          filter: blur(2px) brightness(0.9);
        }
      `),
    ).toEqual([]);
  });

  it("keeps reading after a quote escaped inside a string", () => {
    expect(rules('.a { content: "\\""; }\n.b { color: red; }')).toEqual(["color"]);
  });

  it("reports where a violation is", () => {
    expect(findDesignViolations(".a {\n  color: red;\n}")).toEqual([
      { rule: "color", selector: ".a", declaration: "color: red", line: 2 },
    ]);
  });

  it("allows literal values only in the definitions of a token stylesheet", () => {
    const tokens = ":root { --prism-color-ink: #111; --prism-radius-card: 8px; }";
    expect(findDesignViolations(tokens, { definesTokens: true })).toEqual([]);
    expect(rules(tokens)).toEqual(["color"]);
    expect(
      findDesignViolations(":root { --prism-color-ink: linear-gradient(#111, #222); }", {
        definesTokens: true,
      }).map((violation) => violation.rule),
    ).toEqual(["gradient"]);
    expect(
      findDesignViolations(".a { color: #111; }", { definesTokens: true }).map(
        (violation) => violation.rule,
      ),
    ).toEqual(["color"]);
  });
});

describe("the approved gradient", () => {
  const card =
    ".help-hero { background: linear-gradient(120deg, var(--prism-color-brand-deep), var(--prism-color-brand)); }";
  const allow = { allowGradientIn: [".help-hero"] };

  it("passes on the named selector when every colour is a token", () => {
    expect(findDesignViolations(card, allow)).toEqual([]);
    expect(
      findDesignViolations(
        ".help-hero::before { background: repeating-radial-gradient(ellipse at 95% 20%, transparent 0 29px, var(--prism-color-on-brand) 30px 31px); }",
        { allowGradientIn: [".help-hero::before"] },
      ),
    ).toEqual([]);
  });

  it("still fails without the exception or on another selector", () => {
    expect(rules(card)).toContain("gradient");
    expect(rules(card.replace(".help-hero", ".help-contact"))).toContain("gradient");
    const other = findDesignViolations(card.replace(".help-hero", ".help-contact"), allow);
    expect(other.map((violation) => violation.selector)).toContain(".help-contact");
    expect(other.map((violation) => violation.rule)).toContain("gradient");
  });

  it("still fails when the gradient holds a colour that is not a token", () => {
    for (const css of [
      ".help-hero { background: linear-gradient(#123456, var(--prism-color-brand)); }",
      ".help-hero { background: linear-gradient(red, var(--prism-color-brand)); }",
      ".help-hero { background: linear-gradient(var(--accent), var(--prism-color-brand)); }",
    ])
      expect(findDesignViolations(css, allow).length, css).toBeGreaterThan(0);
  });
});

describe("reading declarations", () => {
  it("names the rule a declaration belongs to, looking through grouping rules", () => {
    const css = `
      @font-face { font-family: "Inter"; }
      @media (max-width: 640px) { .a { color: inherit; } }
    `;
    expect(readDeclarations(css).map((entry) => entry.selector)).toEqual(["@font-face", ".a"]);
  });
});
