// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  fitView,
  minimapFrame,
  panView,
  stepZoom,
  toMinimap,
  viewAtMinimapPoint,
  visibleArea,
  wheelView,
} from "./whiteboard-viewport";
import type { Rect, View } from "./whiteboard-viewport";

// Sizes are in CSS pixels. The cards column is measured unscaled (world units);
// the viewport is the whiteboard area on screen. Expected views were worked out by hand.
const board = { width: 832, height: 600 };
const tallCards = { width: 1000, height: 2000 };
const smallCards = { width: 400, height: 300 };

describe("fit width", () => {
  it("fills the width and starts at the top when the cards are taller than the board", () => {
    expect(fitView({ content: tallCards, viewport: board }, "width")).toEqual({
      x: 32,
      y: 12,
      zoom: 0.768,
    });
  });

  it("is centred and never enlarges past 100% on a wide board", () => {
    const wide = { width: 1400, height: 800 };
    expect(fitView({ content: { width: 1000, height: 400 }, viewport: wide }, "width")).toEqual({
      x: 200,
      y: 32,
      zoom: 1,
    });
  });
});

describe("fit height", () => {
  it("shows every card at once, leaving only the controls strip free at the bottom", () => {
    expect(fitView({ content: tallCards, viewport: board }, "height")).toEqual({
      x: 283.5,
      y: 12,
      zoom: 0.265,
    });
  });

  it("shrinks further when the cards would reach the minimap corner", () => {
    expect(fitView({ content: { width: 1000, height: 640 }, viewport: board }, "height")).toEqual({
      x: 56.625,
      y: 12,
      zoom: 0.71875,
    });
  });

  it("never enlarges past 100%", () => {
    expect(fitView({ content: smallCards, viewport: board }, "height")).toEqual({
      x: 216,
      y: 12,
      zoom: 1,
    });
  });

  it("never shrinks below 25%", () => {
    expect(fitView({ content: { width: 1000, height: 4000 }, viewport: board }, "height")).toEqual({
      x: 291,
      y: 12,
      zoom: 0.25,
    });
  });
});

describe("pan bounds", () => {
  const stage = { content: tallCards, viewport: board };

  it("stops 48 px beside and 12 px above the cards", () => {
    expect(panView(stage, { x: 32, y: 12, zoom: 1 }, 500, 500)).toEqual({ x: 48, y: 12, zoom: 1 });
  });

  it("lets the last card rise above the controls and the minimap, 144 px from the bottom", () => {
    expect(panView(stage, { x: 32, y: 12, zoom: 1 }, -5000, -5000)).toEqual({
      x: -216,
      y: -1544,
      zoom: 1,
    });
  });

  it("keeps cards smaller than the board within the same margins", () => {
    const small = { content: smallCards, viewport: board };
    expect(panView(small, { x: 216, y: 12, zoom: 1 }, -1000, 1000)).toEqual({
      x: 48,
      y: 156,
      zoom: 1,
    });
    expect(panView(small, { x: 216, y: 12, zoom: 1 }, 1000, -1000)).toEqual({
      x: 384,
      y: 12,
      zoom: 1,
    });
  });
});

describe("wheel", () => {
  const stage = { content: tallCards, viewport: board };
  const start = { x: 32, y: 12, zoom: 0.5 };
  const pointer = { x: 232, y: 112 };
  const expectView = (actual: View, expected: View) => {
    expect(actual.x).toBeCloseTo(expected.x, 9);
    expect(actual.y).toBeCloseTo(expected.y, 9);
    expect(actual.zoom).toBeCloseTo(expected.zoom, 9);
  };

  it("pans with the trackpad", () => {
    const view = { x: 100, y: 12, zoom: 0.5 };
    expect(wheelView(stage, view, { deltaX: 10, deltaY: 30, zoom: false }, pointer)).toEqual({
      x: 90,
      y: -18,
      zoom: 0.5,
    });
  });

  it("zooms at the pointer with Ctrl or a pinch, keeping the point under it in place", () => {
    // Doubling the zoom: the card point (400, 200) under the pointer stays at (232, 112).
    const wheel = { deltaX: 0, deltaY: -100 * Math.log(2), zoom: true };
    expectView(wheelView(stage, start, wheel, pointer), { x: -168, y: -88, zoom: 1 });
  });

  it("keeps the zoom between 25% and 200%", () => {
    const zoomIn = { deltaX: 0, deltaY: -1000, zoom: true };
    const zoomOut = { deltaX: 0, deltaY: 1000, zoom: true };
    expect(wheelView(stage, start, zoomIn, pointer).zoom).toBe(2);
    expect(wheelView(stage, start, zoomOut, pointer).zoom).toBe(0.25);
  });
});

describe("zoom buttons", () => {
  const stage = { content: tallCards, viewport: board };
  const fitted = { x: 32, y: 12, zoom: 0.768 };

  it("zooms in by a quarter, rounded to 5%, around the centre of the board", () => {
    // The card point (500, 375) sits at the board centre (416, 300) before and after.
    const view = stepZoom(stage, fitted, "in");
    expect(view.zoom).toBe(0.95);
    expect(view.x).toBeCloseTo(-59, 9);
    expect(view.y).toBeCloseTo(-56.25, 9);
  });

  it("zooms out by the same step", () => {
    expect(stepZoom(stage, fitted, "out").zoom).toBe(0.6);
  });

  it("stops at 25% and 200%", () => {
    expect(stepZoom(stage, { x: 0, y: 0, zoom: 1.8 }, "in").zoom).toBe(2);
    expect(stepZoom(stage, { x: 0, y: 0, zoom: 2 }, "in").zoom).toBe(2);
    expect(stepZoom(stage, { x: 300, y: 12, zoom: 0.25 }, "out").zoom).toBe(0.25);
  });
});

describe("minimap", () => {
  const expectRect = (actual: Rect, expected: Rect) => {
    expect(actual.x).toBeCloseTo(expected.x, 9);
    expect(actual.y).toBeCloseTo(expected.y, 9);
    expect(actual.width).toBeCloseTo(expected.width, 9);
    expect(actual.height).toBeCloseTo(expected.height, 9);
  };

  // Cards 968 × 2016 with a 32 px margin make a 1032 × 2080 frame: 0.05 minimap px per card px,
  // centred horizontally with 38.2 px on each side.
  const stage = { content: { width: 968, height: 2016 }, viewport: { width: 800, height: 600 } };
  const view = { x: -100, y: -500, zoom: 1 };

  it("draws the cards and the visible area inside a frame around the cards", () => {
    const frame = minimapFrame(stage, view);
    expectRect(toMinimap(frame, { x: 0, y: 0, width: 968, height: 300 }), {
      x: 39.8,
      y: 1.6,
      width: 48.4,
      height: 15,
    });
    expectRect(toMinimap(frame, visibleArea(stage, view)), {
      x: 44.8,
      y: 26.6,
      width: 40,
      height: 30,
    });
  });

  it("grows the frame with the visible area when zoomed out", () => {
    const wide = { content: { width: 1000, height: 900 }, viewport: { width: 640, height: 520 } };
    const zoomedOut = { x: 70, y: 20, zoom: 0.5 };
    const frame = minimapFrame(wide, zoomedOut);
    expectRect(toMinimap(frame, visibleArea(wide, zoomedOut)), {
      x: 0,
      y: 0,
      width: 128,
      height: 104,
    });
    expectRect(toMinimap(frame, { x: 0, y: 0, width: 1000, height: 400 }), {
      x: 14,
      y: 4,
      width: 100,
      height: 40,
    });
  });

  it("never lets the visible area leave the minimap", () => {
    const board = { width: 832, height: 600 };
    const cases = [
      { content: { width: 400, height: 300 }, view: { x: 384, y: 156, zoom: 1 } },
      { content: { width: 400, height: 300 }, view: { x: 48, y: 12, zoom: 2 } },
      { content: { width: 1000, height: 2000 }, view: { x: 300, y: 12, zoom: 0.25 } },
      { content: { width: 1000, height: 2000 }, view: { x: -1216, y: -3544, zoom: 2 } },
    ];
    for (const { content, view: seen } of cases) {
      const seenStage = { content, viewport: board };
      const box = toMinimap(minimapFrame(seenStage, seen), visibleArea(seenStage, seen));
      expect(box.x).toBeGreaterThanOrEqual(-1e-9);
      expect(box.y).toBeGreaterThanOrEqual(-1e-9);
      expect(box.x + box.width).toBeLessThanOrEqual(128 + 1e-9);
      expect(box.y + box.height).toBeLessThanOrEqual(104 + 1e-9);
    }
  });

  it("centres the board on the card point under a minimap click", () => {
    // Minimap (64, 52) is card point (484, 1008); it moves to the board centre (400, 300).
    const frame = minimapFrame(stage, view);
    const centred = viewAtMinimapPoint(stage, view, frame, { x: 64, y: 52 });
    expect(centred.x).toBeCloseTo(-84, 9);
    expect(centred.y).toBeCloseTo(-708, 9);
    expect(centred.zoom).toBe(1);
  });
});
