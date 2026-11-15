/**
 * Viewport maths of the What-if whiteboard. Only the cards are moved and scaled:
 * a point of the cards column (world units, unscaled CSS pixels) appears on the
 * board at `world × zoom + (x, y)`.
 */

export interface Size {
  width: number;
  height: number;
}

export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** The unscaled cards column and the board it is shown on. */
export interface Stage {
  content: Size;
  viewport: Size;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point, Size {}

/** A wheel event in pixels; `zoom` is set for Ctrl/⌘ + wheel and for a trackpad pinch. */
export interface Wheel {
  deltaX: number;
  deltaY: number;
  zoom: boolean;
}

export type FitMode = "height" | "width";

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2;

export const MINIMAP: Size = { width: 128, height: 104 };

const ZOOM_STEP = 1.25;

/** Space around the cards when they fill the width. */
const FIT_PAD = 32;
/** Space above and beside the cards when every card is shown. */
const FIT_EDGE = 12;
/** The 30 px controls, 16 px from the bottom, plus 12 px of air. */
const CONTROLS_STRIP = 58;
/** Gap kept between the cards and the minimap corner. */
const MINIMAP_CLEARANCE = 24;
/** Panning stops this far past the cards: above, beside, and below. */
const PAN_TOP = 12;
const PAN_SIDE = 48;
const PAN_BOTTOM = 144;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

const clampAxis = (position: number, content: number, room: number, start: number, end: number) => {
  const last = room - content - end;
  return Math.min(Math.max(position, Math.min(start, last)), Math.max(start, last));
};

/** Keeps the cards on the board: panning stops a little past them on every side. */
export function clampView({ content, viewport }: Stage, view: View): View {
  const zoom = clampZoom(view.zoom);
  return {
    x: clampAxis(view.x, content.width * zoom, viewport.width, PAN_SIDE, PAN_SIDE),
    y: clampAxis(view.y, content.height * zoom, viewport.height, PAN_TOP, PAN_BOTTOM),
    zoom,
  };
}

/** Moves the cards by (dx, dy) screen pixels from `view`. */
export function panView(stage: Stage, view: View, dx: number, dy: number): View {
  return clampView(stage, { ...view, x: view.x + dx, y: view.y + dy });
}

/** Scales the cards to `zoom`, keeping the card point under `point` (board pixels) in place. */
export function zoomAt(stage: Stage, view: View, zoom: number, point: Point): View {
  const next = clampZoom(zoom);
  return clampView(stage, {
    x: point.x - ((point.x - view.x) * next) / view.zoom,
    y: point.y - ((point.y - view.y) * next) / view.zoom,
    zoom: next,
  });
}

/** Ctrl + wheel or a pinch zooms at the pointer; any other wheel pans. */
export function wheelView(stage: Stage, view: View, wheel: Wheel, point: Point): View {
  if (wheel.zoom) return zoomAt(stage, view, view.zoom * Math.exp(-wheel.deltaY * 0.01), point);
  return panView(stage, view, -wheel.deltaX, -wheel.deltaY);
}

/** The − and + buttons: a quarter step, rounded to 5%, around the centre of the board. */
export function stepZoom(stage: Stage, view: View, direction: "in" | "out"): View {
  const factor = direction === "in" ? ZOOM_STEP : 1 / ZOOM_STEP;
  const zoom = Math.round(view.zoom * factor * 20) / 20;
  const centre = { x: stage.viewport.width / 2, y: stage.viewport.height / 2 };
  return zoomAt(stage, view, zoom, centre);
}

/**
 * "width": the cards fill the board's width from the top (the first view).
 * "height": every card in one view, as large as possible. Only the controls strip is
 * kept free at the bottom; the minimap corner is avoided only when the cards would
 * actually reach it. Neither enlarges past 100%.
 */
export function fitView(stage: Stage, mode: FitMode): View {
  const { content, viewport } = stage;
  const { width, height } = viewport;
  if (mode === "width") {
    const zoom = clampZoom(Math.min((width - FIT_PAD * 2) / content.width, 1));
    return clampView(stage, { x: (width - content.width * zoom) / 2, y: FIT_PAD, zoom });
  }
  let zoom = Math.min(
    (width - FIT_EDGE * 2) / content.width,
    (height - FIT_EDGE - CONTROLS_STRIP) / content.height,
    1,
  );
  const mapRoom = MINIMAP.width + MINIMAP_CLEARANCE;
  const reachesMinimap =
    (width + content.width * zoom) / 2 > width - mapRoom &&
    FIT_EDGE + content.height * zoom > height - MINIMAP.height - MINIMAP_CLEARANCE;
  if (reachesMinimap) {
    zoom = Math.min(
      zoom,
      Math.max(
        (width - mapRoom * 2) / content.width,
        (height - FIT_EDGE - MINIMAP.height - MINIMAP_CLEARANCE) / content.height,
      ),
    );
  }
  zoom = clampZoom(zoom);
  return clampView(stage, { x: (width - content.width * zoom) / 2, y: FIT_EDGE, zoom });
}

/** The part of the cards column (world units) shown on the board. */
export function visibleArea({ viewport }: Stage, view: View): Rect {
  return {
    x: -view.x / view.zoom,
    y: -view.y / view.zoom,
    width: viewport.width / view.zoom,
    height: viewport.height / view.zoom,
  };
}

/** How world units are drawn in the minimap: `(world − origin) × scale + offset`. */
export interface MinimapFrame {
  origin: Point;
  scale: number;
  offset: Point;
}

/**
 * The minimap frame covers the cards (with a margin) and the visible area together,
 * so it zooms out with the view and the visible box never leaves the minimap.
 */
export function minimapFrame(stage: Stage, view: View): MinimapFrame {
  const { content } = stage;
  const seen = visibleArea(stage, view);
  const left = Math.min(-FIT_PAD, seen.x);
  const top = Math.min(-FIT_PAD, seen.y);
  const width = Math.max(content.width + FIT_PAD, seen.x + seen.width) - left;
  const height = Math.max(content.height + FIT_PAD, seen.y + seen.height) - top;
  const scale = Math.min(MINIMAP.width / width, MINIMAP.height / height);
  return {
    origin: { x: left, y: top },
    scale,
    offset: {
      x: (MINIMAP.width - width * scale) / 2,
      y: (MINIMAP.height - height * scale) / 2,
    },
  };
}

/** A world rectangle in minimap pixels. */
export function toMinimap({ origin, scale, offset }: MinimapFrame, rect: Rect): Rect {
  return {
    x: offset.x + (rect.x - origin.x) * scale,
    y: offset.y + (rect.y - origin.y) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** Centres the board on the card point under `point` (minimap pixels) in `frame`. */
export function viewAtMinimapPoint(
  stage: Stage,
  view: View,
  { origin, scale, offset }: MinimapFrame,
  point: Point,
): View {
  const world = {
    x: (point.x - offset.x) / scale + origin.x,
    y: (point.y - offset.y) / scale + origin.y,
  };
  return clampView(stage, {
    x: stage.viewport.width / 2 - world.x * view.zoom,
    y: stage.viewport.height / 2 - world.y * view.zoom,
    zoom: view.zoom,
  });
}
