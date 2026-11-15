import { ArrowsOutLineHorizontal } from "@phosphor-icons/react/dist/csr/ArrowsOutLineHorizontal";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { Minus } from "@phosphor-icons/react/dist/csr/Minus";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Hint } from "../../../shared/ui/hint";
import {
  MINIMAP,
  fitView,
  minimapFrame,
  panView,
  stepZoom,
  toMinimap,
  viewAtMinimapPoint,
  visibleArea,
  wheelView,
} from "./whiteboard-viewport";
import type { FitMode, MinimapFrame, Point, Rect, Stage, View } from "./whiteboard-viewport";
import "./what-if-whiteboard.css";

const DOT_SPACING = 20;
const fitLabel: Record<FitMode, string> = { height: "Pas tinggi", width: "Pas lebar" };

interface Layout {
  stage: Stage;
  cards: Rect[];
}

const emptyLayout: Layout = {
  stage: { content: { width: 0, height: 0 }, viewport: { width: 0, height: 0 } },
  cards: [],
};

const toMinimapStyle = (rect: Rect) => ({
  left: rect.x,
  top: rect.y,
  width: rect.width,
  height: rect.height,
});

/**
 * Read-only board for the What-if result cards. Dragging anywhere pans, the wheel pans,
 * Ctrl/⌘ + wheel or a pinch zooms at the pointer. Only the cards move; the controls and
 * the minimap stay in place. The view is kept while the cards change.
 */
export function WhatIfWhiteboard({ children }: { children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const minimap = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const drag = useRef<{ pointerId: number; pointer: Point; view: View } | null>(null);
  const [view, setView] = useState<View>({ x: 32, y: 32, zoom: 1 });
  const [layout, setLayout] = useState<Layout>(emptyLayout);
  const [dragging, setDragging] = useState(false);
  const [nextFit, setNextFit] = useState<FitMode>("height");
  // While the Evaluator drags inside the minimap its frame holds still under the pointer.
  const [heldFrame, setHeldFrame] = useState<MinimapFrame | null>(null);
  const dotsId = useId();

  /** The board and the unscaled cards column as they are now. */
  const readStage = useCallback((): Stage | undefined => {
    const viewport = board.current;
    const content = column.current;
    if (!viewport || !content) return undefined;
    return {
      content: { width: content.offsetWidth, height: content.offsetHeight },
      viewport: { width: viewport.clientWidth, height: viewport.clientHeight },
    };
  }, []);

  const measure = useCallback(() => {
    const stage = readStage();
    if (!stage || !column.current) return;
    setLayout({
      stage,
      cards: Array.from(column.current.children, (child) => {
        const card = child as HTMLElement;
        return {
          x: card.offsetLeft,
          y: card.offsetTop,
          width: card.offsetWidth,
          height: card.offsetHeight,
        };
      }),
    });
    // The first view fills the width, once the cards have a size.
    if (!placed.current && stage.content.width > 0 && stage.viewport.width > 0) {
      placed.current = true;
      setView(fitView(stage, "width"));
    }
  }, [readStage]);

  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (board.current) observer.observe(board.current);
    if (column.current) {
      observer.observe(column.current);
      for (const card of column.current.children) observer.observe(card);
    }
    return () => observer.disconnect();
  }, [measure]);

  // React registers wheel listeners as passive; a native one may cancel page zoom and scroll.
  useEffect(() => {
    const viewport = board.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const stage = readStage();
      if (!stage) return;
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? stage.viewport.height
            : 1;
      const box = viewport.getBoundingClientRect();
      const wheel = {
        deltaX: event.deltaX * unit,
        deltaY: event.deltaY * unit,
        zoom: event.ctrlKey || event.metaKey,
      };
      const point = { x: event.clientX - box.left, y: event.clientY - box.top };
      setView((current) => wheelView(stage, current, wheel, point));
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [readStage]);

  // One pointer pans at a time; a second finger or pen neither moves nor ends that drag.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    const target = event.target as Node;
    if (controls.current?.contains(target) || minimap.current?.contains(target)) return;
    drag.current = {
      pointerId: event.pointerId,
      pointer: { x: event.clientX, y: event.clientY },
      view,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const stage = readStage();
    if (!stage) return;
    const dx = event.clientX - start.pointer.x;
    const dy = event.clientY - start.pointer.y;
    setView(panView(stage, start.view, dx, dy));
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  };

  const zoom = (direction: "in" | "out") => {
    const stage = readStage();
    if (stage) setView((current) => stepZoom(stage, current, direction));
  };
  const fit = () => {
    const stage = readStage();
    if (!stage) return;
    setView(fitView(stage, nextFit));
    setNextFit(nextFit === "height" ? "width" : "height");
  };

  const liveFrame = minimapFrame(layout.stage, view);
  const frame = heldFrame ?? liveFrame;
  const centreAt = (event: ReactPointerEvent<HTMLDivElement>, held: MinimapFrame) => {
    const stage = readStage();
    if (!stage) return;
    const box = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - box.left, y: event.clientY - box.top };
    setView((current) => viewAtMinimapPoint(stage, current, held, point));
  };
  const releaseMinimap = () => setHeldFrame(null);

  const dot = DOT_SPACING * view.zoom;
  return (
    <div
      ref={board}
      className={`what-if-whiteboard${dragging ? " is-dragging" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
    >
      <svg className="what-if-whiteboard-dots" aria-hidden="true">
        <defs>
          <pattern
            id={dotsId}
            width={dot}
            height={dot}
            x={view.x % dot}
            y={view.y % dot}
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${dotsId})`} />
      </svg>
      <div
        className="what-if-whiteboard-world"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
      >
        <div ref={column} className="what-if-cards">
          {children}
        </div>
      </div>
      <div
        ref={controls}
        className="what-if-whiteboard-controls"
        role="toolbar"
        aria-label="Navigasi whiteboard"
      >
        <div className="what-if-zoom">
          <button
            type="button"
            className="what-if-zoom-button"
            aria-label="Perkecil"
            onClick={() => zoom("out")}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <span className="what-if-zoom-value">{Math.round(view.zoom * 100)}%</span>
          <button
            type="button"
            className="what-if-zoom-button"
            aria-label="Perbesar"
            onClick={() => zoom("in")}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        <Hint label={fitLabel[nextFit]}>
          <button
            type="button"
            className="what-if-fit"
            aria-label={`Tengahkan, ${fitLabel[nextFit].toLowerCase()}`}
            onClick={fit}
          >
            {nextFit === "height" ? (
              <ArrowsOutLineVertical size={16} aria-hidden="true" />
            ) : (
              <ArrowsOutLineHorizontal size={16} aria-hidden="true" />
            )}
            Tengahkan
          </button>
        </Hint>
      </div>
      <div
        ref={minimap}
        className="what-if-minimap"
        style={{ width: MINIMAP.width, height: MINIMAP.height }}
        role="img"
        aria-label="Minimap"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setHeldFrame(liveFrame);
          centreAt(event, liveFrame);
        }}
        onPointerMove={(event) => {
          if (heldFrame) centreAt(event, heldFrame);
        }}
        onPointerUp={releaseMinimap}
        onPointerCancel={releaseMinimap}
        onLostPointerCapture={releaseMinimap}
      >
        {layout.cards.map((card, index) => (
          <span
            key={index}
            className="what-if-minimap-card"
            style={toMinimapStyle(toMinimap(frame, card))}
          />
        ))}
        <span
          className="what-if-minimap-view"
          style={toMinimapStyle(toMinimap(frame, visibleArea(layout.stage, view)))}
        />
      </div>
    </div>
  );
}
