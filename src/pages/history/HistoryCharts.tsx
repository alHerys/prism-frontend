import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { historyChartDay } from "../../shared/formatting/display";
import { shortDay, type DayCount } from "./history-statistics";
import type { HistoryChartPart } from "./view-models";

/** Width of the element, following resizes; a fallback keeps the chart drawable before layout. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width || fallback] as const;
}

/** A round number at or above the largest value, so the top gridline reads easily. */
const niceMax = (value: number) => {
  if (value <= 4) return Math.max(1, value);
  const step = Math.pow(10, Math.floor(Math.log10(value)));
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * step >= value) ?? 10) * step;
};

/** Column rounded at the top, standing on the baseline. */
const column = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
};

const pressKey = (event: KeyboardEvent, action: () => void) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  action();
};

/** Activity per day as columns; a day with activity can be chosen to filter the table. */
export function DayColumns({
  days,
  labelledBy,
  selected,
  onSelect,
  height = 196,
}: {
  days: DayCount[];
  labelledBy: string;
  selected?: string;
  onSelect: (day: string) => void;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(480);
  const left = 28;
  const right = 4;
  const top = 20;
  const bottom = 24;
  const plotW = Math.max(0, width - left - right);
  const plotH = height - top - bottom;
  const max = niceMax(Math.max(1, ...days.map((d) => d.count)));
  const band = days.length ? plotW / days.length : plotW;
  const barW = Math.max(3, Math.min(28, band - 4));
  const cx = (i: number) => left + band * i + band / 2;
  const y = (value: number) => top + plotH - (value / max) * plotH;
  const ticks = [0, max / 2, max].filter(
    (v, i, all) => Number.isInteger(v) && all.indexOf(v) === i,
  );
  const labelEvery = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(plotW / 64))));
  const last = days.length - 1;
  return (
    <div ref={ref} className="history-chart" data-selection={selected ? "" : undefined}>
      <svg width={width} height={height} role="group" aria-labelledby={labelledBy}>
        {ticks.map((tick) => (
          <g key={tick} aria-hidden="true">
            <line
              className="history-gridline"
              x1={left}
              x2={width - right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="history-axis" x={left - 8} y={y(tick) + 4} textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const tip = `${historyChartDay(d.day)}: ${d.count} aktivitas`;
          const showLabel = i === last || (i % labelEvery === 0 && last - i >= labelEvery * 0.75);
          const parts = (
            <>
              <title>{tip}</title>
              <rect
                className="history-hit-area"
                x={cx(i) - band / 2}
                y={top}
                width={band}
                height={plotH}
              />
              {d.count > 0 && (
                <>
                  <path
                    className="history-column"
                    d={column(cx(i) - barW / 2, y(d.count), barW, y(0) - y(d.count))}
                  />
                  <text
                    className="history-column-value"
                    x={cx(i)}
                    y={y(d.count) - 6}
                    textAnchor="middle"
                  >
                    {d.count}
                  </text>
                </>
              )}
            </>
          );
          return (
            <g key={d.day}>
              {showLabel && (
                <text
                  className="history-axis"
                  aria-hidden="true"
                  x={cx(i)}
                  y={height - 6}
                  textAnchor={i === last ? "end" : i === 0 ? "start" : "middle"}
                  dx={i === last ? band / 2 : i === 0 ? -band / 2 : 0}
                >
                  {shortDay(d.day)}
                </text>
              )}
              {d.count > 0 ? (
                <g
                  className="history-day"
                  role="button"
                  tabIndex={0}
                  aria-label={tip}
                  aria-pressed={selected === d.day}
                  data-selected={selected === d.day || undefined}
                  onClick={() => onSelect(d.day)}
                  onKeyDown={(event) => pressKey(event, () => onSelect(d.day))}
                >
                  {parts}
                </g>
              ) : (
                <g className="history-day" aria-hidden="true">
                  {parts}
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Horizontal bars, label left and count right; each row filters the table. */
export function PartBars({
  parts,
  onSelect,
  label,
}: {
  parts: HistoryChartPart[];
  onSelect: (key: string) => void;
  label: string;
}) {
  const max = Math.max(1, ...parts.map((part) => part.value));
  return (
    <ul className="history-bars" aria-label={label}>
      {parts.map((part) => (
        <li key={part.key}>
          <button
            type="button"
            className="history-bar"
            aria-pressed={part.active}
            onClick={() => onSelect(part.key)}
          >
            <span className="history-bar-label">{part.label}</span>
            <span className="history-bar-track" aria-hidden="true">
              <span
                className="history-bar-fill"
                style={{ width: `${part.value ? Math.max(2, (part.value / max) * 100) : 0}%` }}
              />
            </span>
            <span className="history-bar-value">{part.value}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Donut of activity per module with the total inside; the legend beside it filters the table. */
export function ModuleDonut({
  parts,
  onSelect,
  label,
  size = 112,
}: {
  parts: HistoryChartPart[];
  onSelect: (key: string) => void;
  label: string;
  size?: number;
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const radius = size / 2 - 12;
  const circumference = 2 * Math.PI * radius;
  const gap = parts.filter((part) => part.value > 0).length > 1 ? 3 : 0;
  const centre = size / 2;
  let offset = 0;
  const segments = parts.flatMap((part) => {
    if (!part.value) return [];
    const length = (part.value / total) * circumference;
    const dash = Math.max(0.5, length - gap);
    const start = offset;
    offset += length;
    return [{ part, dash, start }];
  });
  return (
    <div className="history-donut-layout">
      <div
        className="history-donut"
        role="img"
        aria-label={`${label}: ${parts.map((part) => `${part.label} ${part.value}`).join(", ")}`}
        data-selection={parts.some((part) => part.active) ? "" : undefined}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {!segments.length && (
            <circle className="history-donut-track" cx={centre} cy={centre} r={radius} />
          )}
          {segments.map(({ part, dash, start }) => (
            <circle
              key={part.key}
              className="history-donut-segment"
              data-module={part.key}
              data-selected={part.active || undefined}
              cx={centre}
              cy={centre}
              r={radius}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-start}
              transform={`rotate(-90 ${centre} ${centre})`}
              onClick={() => onSelect(part.key)}
            >
              <title>{`${part.label}: ${part.value}`}</title>
            </circle>
          ))}
        </svg>
        <strong className="history-donut-total">{total}</strong>
      </div>
      <ul className="history-legend" aria-label={label}>
        {parts.map((part) => (
          <li key={part.key}>
            <button type="button" aria-pressed={part.active} onClick={() => onSelect(part.key)}>
              <span className="history-module-dot" data-module={part.key} aria-hidden="true" />
              <span className="history-legend-label">{part.label}</span>
              <strong>{part.value}</strong>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
