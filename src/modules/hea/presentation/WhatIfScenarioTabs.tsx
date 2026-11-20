import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import * as Dialog from "@radix-ui/react-dialog";
import { useLayoutEffect, useRef, useState } from "react";
import { Hint } from "../../../shared/ui/hint";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { ScenarioListing } from "../application/what-if";

export const OLD_SCENARIO = "Dibuat dari Hasil Evaluasi lama";
export const tabId = (scenarioId?: string) =>
  scenarioId ? `what-if-tab-${scenarioId}` : "what-if-tab-simulation";

/**
 * The scenario tabs that fit, newest first, given each tab's width. A Skenario Tersimpan opened
 * from the menu takes the place of the last tab shown. `room` is the width left beside Simulasi,
 * `more` the width the "Lainnya" menu takes once a tab does not fit.
 */
function fitting(widths: number[], room: number, more: number, open: number) {
  for (let count = widths.length; count > 0; count--) {
    const shown = Array.from({ length: count }, (_, index) => index);
    if (open >= count) shown[count - 1] = open;
    const width = shown.reduce((sum, index) => sum + widths[index], 0);
    if (width <= (count < widths.length ? room - more : room)) return shown;
  }
  return [];
}

function ScenarioTab({
  listing,
  active,
  onSelect,
  onRemove,
}: {
  listing: ScenarioListing;
  active: boolean;
  onSelect?: () => void;
  onRemove?: () => void;
}) {
  const { scenario } = listing;
  const lock = (
    <span className="what-if-tab-lock">
      <Lock size={14} role="img" aria-label="Hanya-baca" />
    </span>
  );
  return (
    <span className={`what-if-tab is-scenario${active ? " is-active" : ""}`}>
      <button
        type="button"
        role="tab"
        id={onSelect && tabId(scenario.id)}
        aria-selected={active}
        aria-controls={onSelect && active ? "what-if-board" : undefined}
        tabIndex={active ? 0 : -1}
        onClick={onSelect}
      >
        {onSelect ? <Hint label="Skenario Tersimpan, hanya-baca">{lock}</Hint> : lock}
        <span className="what-if-tab-name">{scenario.name}</span>
      </button>
      {active && (
        <button
          type="button"
          className="what-if-tab-remove"
          aria-label={`Hapus ${scenario.name}`}
          onClick={onRemove}
        >
          <Trash size={14} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

function MoreMenu({
  hidden,
  onSelect,
  onRemove,
}: {
  hidden: readonly ScenarioListing[];
  onSelect: (id: string) => void;
  onRemove: (listing: ScenarioListing) => void;
}) {
  const [open, setOpen] = useState(false);
  const timeParts = useWorkspaceTimeParts();
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <div className="what-if-more">
        <Dialog.Trigger asChild>
          <button type="button" className="what-if-more-trigger">
            Lainnya ({hidden.length}) <CaretDown size={14} aria-hidden="true" />
          </button>
        </Dialog.Trigger>
        <Dialog.Content className="what-if-more-menu" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Skenario Tersimpan lainnya</Dialog.Title>
          <ul>
            {hidden.map((listing) => {
              const { scenario, old } = listing;
              const when = timeParts(scenario.savedAt);
              return (
                <li key={scenario.id}>
                  <button
                    type="button"
                    className="what-if-more-open"
                    onClick={() => {
                      setOpen(false);
                      onSelect(scenario.id);
                    }}
                  >
                    <strong>{scenario.name}</strong>
                    <span className="what-if-scenario-when">
                      {scenario.actor && <>{scenario.actor.name} · </>}
                      {when.date}, {when.time}
                    </span>
                    {scenario.note && (
                      <span className="what-if-scenario-note">{scenario.note}</span>
                    )}
                    {old && <span className="what-if-status">{OLD_SCENARIO}</span>}
                  </button>
                  <button
                    type="button"
                    className="what-if-scenario-remove"
                    aria-label={`Hapus ${scenario.name}`}
                    onClick={() => {
                      setOpen(false);
                      onRemove(listing);
                    }}
                  >
                    <Trash size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}

/**
 * "Simulasi", then the Skenario Tersimpan of the Pengadaan as locked tabs, newest first, as many
 * as fit beside it; the rest are in the "Lainnya (n)" menu. The open scenario tab can be deleted.
 */
export function WhatIfScenarioTabs({
  scenarios,
  active,
  onSelect,
  onRemove,
}: {
  scenarios: readonly ScenarioListing[];
  /** The open Skenario Tersimpan; none for Simulasi. */
  active?: string;
  onSelect: (scenarioId?: string) => void;
  onRemove: (listing: ScenarioListing) => void;
}) {
  // Every tab is drawn once more out of sight, as it would look, to measure what fits.
  const strip = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<readonly string[]>([]);
  const ids = scenarios.map((listing) => listing.scenario.id).join(" ");
  useLayoutEffect(() => {
    const box = strip.current;
    const sizes = ruler.current;
    if (!box || !sizes) return;
    const measure = () => {
      const width = (element: Element | null | undefined) =>
        element?.getBoundingClientRect().width ?? 0;
      const style = getComputedStyle(box);
      const gap = (element: Element | null) =>
        element ? parseFloat(getComputedStyle(element).columnGap) || 0 : 0;
      const inner =
        box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const tabGap = gap(box.querySelector("[role=tablist]"));
      const tabs = Array.from(sizes.querySelectorAll("[data-measure-tab]"));
      const fit = fitting(
        tabs.map((tab) => width(tab) + tabGap),
        inner - width(sizes.querySelector("[data-measure-simulation]")),
        width(sizes.querySelector("[data-measure-more]")) + gap(box),
        scenarios.findIndex((listing) => listing.scenario.id === active),
      );
      const next = fit.map((index) => scenarios[index].scenario.id);
      setShown((current) => (current.join(" ") === next.join(" ") ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    // Widths measured with a fallback font change once the web font arrives.
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      observer.disconnect();
    };
    // The tabs measured change with the scenarios and the open one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, active]);

  const visible = scenarios.filter((listing) => shown.includes(listing.scenario.id));
  const hidden = scenarios.filter((listing) => !shown.includes(listing.scenario.id));
  return (
    <div className="what-if-tabs" ref={strip}>
      <div
        className="what-if-tablist"
        role="tablist"
        aria-label="Simulasi dan Skenario Tersimpan"
        onKeyDown={(event) => {
          // Arrow keys, Home and End move between the tabs; Enter or Space opens one.
          const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]"));
          const at = tabs.indexOf(document.activeElement as HTMLElement);
          const next =
            event.key === "ArrowRight"
              ? at + 1
              : event.key === "ArrowLeft"
                ? at - 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? tabs.length - 1
                    : undefined;
          if (next === undefined || at < 0) return;
          event.preventDefault();
          tabs[(next + tabs.length) % tabs.length]?.focus();
        }}
      >
        <button
          type="button"
          role="tab"
          id={tabId()}
          aria-selected={!active}
          aria-controls={active ? undefined : "what-if-board"}
          tabIndex={active ? -1 : 0}
          className="what-if-tab"
          onClick={() => onSelect(undefined)}
        >
          Simulasi
        </button>
        {visible.map((listing) => (
          <ScenarioTab
            key={listing.scenario.id}
            listing={listing}
            active={listing.scenario.id === active}
            onSelect={() => onSelect(listing.scenario.id)}
            onRemove={() => onRemove(listing)}
          />
        ))}
      </div>
      {hidden.length > 0 && <MoreMenu hidden={hidden} onSelect={onSelect} onRemove={onRemove} />}
      <div className="what-if-tabs-ruler" aria-hidden="true" inert>
        <div ref={ruler}>
          <span className="what-if-tab" data-measure-simulation>
            Simulasi
          </span>
          {scenarios.map((listing) => (
            <span key={listing.scenario.id} data-measure-tab>
              <ScenarioTab listing={listing} active={listing.scenario.id === active} />
            </span>
          ))}
          <span className="what-if-more-trigger" data-measure-more>
            Lainnya ({scenarios.length}) <CaretDown size={14} aria-hidden="true" />
          </span>
        </div>
      </div>
    </div>
  );
}
