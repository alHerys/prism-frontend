import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Circle } from "@phosphor-icons/react/dist/csr/Circle";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SlotReading } from "../upload/useSpreadsheetImport";
import { readingSteps, timeLeft } from "./progress";
import type { ReadingStepView } from "./progress";
import "./reading.css";

/** Seconds since `from`, counted every second. */
function useElapsed(from: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, (now - from) / 1000);
}

const ICONS = {
  DONE: <Check size={16} weight="bold" aria-hidden="true" />,
  NOW: <CircleNotch className="loading-indicator" size={16} aria-hidden="true" />,
  TODO: <Circle size={16} aria-hidden="true" />,
};

/** The steps of a reading, the one under way spinning; assistive tools hear that one. */
export function ReadingStepList({
  steps,
  label = "Langkah membaca",
}: {
  steps: ReadingStepView[];
  label?: string;
}) {
  return (
    <>
      <ol className="reading-steps" aria-label={label}>
        {steps.map((step, index) => (
          <li
            key={index}
            data-state={step.state}
            aria-current={step.state === "NOW" ? "step" : undefined}
          >
            {ICONS[step.state]}
            {step.label}
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {steps.find((step) => step.state === "NOW")?.label}
      </p>
    </>
  );
}

/** The card while its file is read: the reader's steps, the time left, and Batal. */
function ReadingSteps({ reading }: { reading: SlotReading }) {
  const left = timeLeft(reading.progress, useElapsed(reading.startedAt));
  const steps = readingSteps(reading.progress);
  return (
    <div className="reading-card">
      <p className="reading-file">
        <FileXls size={20} aria-hidden="true" />
        <strong>{reading.name}</strong>
      </p>
      <ReadingStepList steps={steps} />
      {left && <p className="reading-time">{left}</p>}
      <button type="button" className="btn small" onClick={reading.cancel}>
        Batal
      </button>
    </div>
  );
}

/**
 * A card's file that is read, or waits to be reviewed, while the Evaluator works anywhere; while
 * its review opens, the card or dialog around it is covered.
 */
export function ReadingStatus({ reading }: { reading: SlotReading }) {
  const cover = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A dialog scrolled down keeps its cover where the Evaluator looks; it stops scrolling (CSS).
    const box = cover.current?.offsetParent;
    if (!cover.current || !(box instanceof HTMLElement)) return;
    cover.current.style.top = `${box.scrollTop}px`;
    cover.current.style.bottom = `${-box.scrollTop}px`;
  }, [reading.publishing]);
  if (reading.status === "READING") return <ReadingSteps reading={reading} />;
  const opening = `Membuka ${reading.name}`;
  return (
    <div className="reading-status">
      {reading.publishing && (
        <div ref={cover} className="reading-opening" role="status" aria-label={opening}>
          <CircleNotch className="loading-indicator" size={32} aria-hidden="true" />
          <strong>{opening}</strong>
        </div>
      )}
      <FileXls className="reading-status-icon" size={28} aria-hidden="true" />
      <div className="reading-status-text">
        <strong>{reading.name}</strong>
        <span className="badge success">Siap direview</span>
      </div>
      <button
        type="button"
        className="btn small"
        aria-label={`Lihat ${reading.name}`}
        disabled={reading.publishing}
        onClick={reading.open}
      >
        Lihat
      </button>
    </div>
  );
}
