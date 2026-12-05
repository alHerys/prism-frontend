import { expect, it } from "vitest";
import { percentInput, ratioInput } from "./percentage-input";
import { toPercent, toRatio } from "./review-input";

// Preferensi and TKDN show a comma like every other percentage; a dot typed is still taken
// (Hery, 5 December 2026).
it("shows a stored Preferensi with a decimal comma", () => {
  expect(percentInput("0.125")).toBe("12,5");
  expect(percentInput("0.2")).toBe("20");
});

it("takes a Preferensi typed with a comma or a dot", () => {
  expect(ratioInput("12,5")).toBe("0.125");
  expect(ratioInput("12.5")).toBe("0.125");
});

it("shows a TKDN with a decimal comma and takes either mark back", () => {
  expect(toPercent("0.6382")).toBe("63,82");
  expect(toRatio("63,82")).toBe("0.6382");
  expect(toRatio("63.82")).toBe("0.6382");
});
