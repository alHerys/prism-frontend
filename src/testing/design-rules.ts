export type DesignRule = "font-size" | "color" | "gradient" | "radius";

export interface DesignViolation {
  rule: DesignRule;
  selector: string;
  declaration: string;
  line: number;
}

export interface Declaration {
  selector: string;
  property: string;
  value: string;
  line: number;
}

const colorProperty =
  /^(color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|fill|stroke|caret-color|accent-color|text-decoration(-color)?|text-shadow|box-shadow|filter|backdrop-filter|stop-color|flood-color|lighting-color|scrollbar-color|column-rule(-color)?)$/;
const radiusProperty = /^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const literalColor = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i;
const scaleSize = /^var\(--prism-text-(title|panel|body|caption)-size\)$/;
const colorToken = /var\(\s*--prism-(color|shadow)-[a-z0-9-]+\s*\)/g;
const radiusToken = /^var\(--prism-radius-(card|control|pill)\)$/;
const nonColorWord =
  /^(transparent|currentcolor|inherit|initial|unset|revert|none|hidden|solid|dashed|dotted|double|groove|ridge|outset|inset|thin|medium|thick|auto|no-repeat|repeat|repeat-x|repeat-y|round|space|fixed|scroll|local|border-box|padding-box|content-box|underline|overline|line-through|wavy|blur|brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia|drop-shadow|center|top|bottom|left|right|cover|contain)$/i;
const groupingRule = /^@(media|supports|container|layer)\b/;

/** Reads every declaration, keeping the rule it belongs to and its source line. */
export function readDeclarations(css: string): Declaration[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  const declarations: Declaration[] = [];
  const selectors: string[] = [];
  let buffer = "";
  let start = 0;
  let line = 1;
  let quote = "";
  let escaped = false;
  let depth = 0;

  const finishDeclaration = () => {
    const text = buffer.trim();
    const colon = text.indexOf(":");
    if (text && colon > 0 && !text.startsWith("@")) {
      declarations.push({
        selector: [...selectors].reverse().find((selector) => !groupingRule.test(selector)) ?? "",
        property: text.slice(0, colon).trim(),
        value: text.slice(colon + 1).trim(),
        line: start,
      });
    }
    buffer = "";
  };

  for (const character of source) {
    if (!buffer.trim() && character.trim()) start = line;
    if (character === "\n") line += 1;
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
    } else if (depth === 0 && character === "{") {
      selectors.push(buffer.trim());
      buffer = "";
      continue;
    } else if (depth === 0 && character === ";") {
      finishDeclaration();
      continue;
    } else if (depth === 0 && character === "}") {
      finishDeclaration();
      selectors.pop();
      continue;
    }
    buffer += character;
  }
  return declarations;
}

function withoutLiteralText(value: string) {
  return value
    .replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/gi, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
}

function breaksColorRule({ property }: Declaration, plain: string, definesTokens: boolean) {
  if (definesTokens && property.startsWith("--prism-")) return false;
  if (literalColor.test(plain)) return true;
  if (!colorProperty.test(property)) return false;
  const rest = plain.replace(colorToken, " ");
  if (/var\(/i.test(rest)) return true;
  const words = rest.replace(/[-+]?(\d*\.)?\d+[a-z%]*/gi, " ").match(/[a-z][a-z-]*/gi) ?? [];
  return words.some((word) => !nonColorWord.test(word));
}

const gradientCall =
  /\b(?:repeating-)?(?:linear|radial|conic)-gradient\(((?:[^()]|\([^()]*\))*)\)/gi;
const gradientGeometry =
  /^(ellipse|circle|at|to|from|in|top|bottom|left|right|center|closest-side|farthest-side|closest-corner|farthest-corner|transparent)$/i;

/**
 * For the one approved gradient: removes each gradient call from the value, but only if every
 * colour inside it is a design token (or transparent). Anything else stays in the value and fails.
 */
function withoutApprovedGradients(value: string) {
  return value.replace(gradientCall, (call, inner: string) => {
    const rest = inner.replace(colorToken, " ").replace(/[-+]?(\d*\.)?\d+[a-z%]*/gi, " ");
    const words = rest.match(/[a-z][a-z-]*/gi) ?? [];
    const clean = !/var\(|#|\(/i.test(rest) && words.every((word) => gradientGeometry.test(word));
    return clean ? " " : call;
  });
}

function breaksRadiusRule({ selector, value }: Declaration) {
  return value.split(/[\s/]+/).some((part) => {
    if (part === "0" || part === "inherit") return false;
    if (!radiusToken.test(part)) return true;
    return part.includes("-pill") && !/status|badge/i.test(selector);
  });
}

/**
 * Checks one stylesheet against the visual contract. A stylesheet that defines
 * tokens may hold literal values, but only inside its `--prism-*` definitions.
 */
export function findDesignViolations(
  css: string,
  {
    definesTokens = false,
    allowGradientIn = [],
  }: {
    definesTokens?: boolean;
    /** Exact selectors that may carry a token-coloured gradient. Empty for every other rule. */
    allowGradientIn?: readonly string[];
  } = {},
): DesignViolation[] {
  return readDeclarations(css).flatMap((declaration) => {
    const value = declaration.value.replace(/\s*!important$/i, "");
    const entry = { ...declaration, value };
    const { property, selector, line } = entry;
    const plain = allowGradientIn.includes(selector)
      ? withoutApprovedGradients(withoutLiteralText(value))
      : withoutLiteralText(value);
    const broken: DesignRule[] = [];
    if (
      (property === "font-size" && value !== "inherit" && !scaleSize.test(value)) ||
      (property === "font" && value !== "inherit")
    )
      broken.push("font-size");
    if (breaksColorRule(entry, plain, definesTokens)) broken.push("color");
    if (/gradient\(/i.test(plain)) broken.push("gradient");
    if (radiusProperty.test(property) && breaksRadiusRule(entry)) broken.push("radius");
    return broken.map((rule) => ({
      rule,
      selector,
      declaration: `${property}: ${declaration.value}`,
      line,
    }));
  });
}
