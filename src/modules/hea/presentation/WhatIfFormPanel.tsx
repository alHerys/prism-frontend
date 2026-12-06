import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { pct } from "../../../shared/formatting/display";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type {
  TkdnOption,
  WhatIfEntry,
  WhatIfResult,
  WhatIfVendor,
  WhatIfWorkspace,
} from "../application/what-if";
import { offerTotalKey } from "../application/what-if";
import { cellKey, cellValue, compareDecimals, tkdnKey } from "../domain/what-if";
import type {
  AmountColumn,
  CostAmounts,
  CostSection,
  TkdnAdjust,
  WhatIfCell,
  WhatIfForm,
} from "../domain/what-if";
import { WhatIfEditPanel } from "./WhatIfEditPanel";
import { WhatIfPicker } from "./WhatIfPicker";
import { WhatIfTkdnPanel } from "./WhatIfTkdnPanel";
import { amount, percent } from "../application/what-if-format";
import "./what-if-edit.css";

/** The selected cell, and the typed and locked cells of the Vendor shown, by cellKey. */
interface TableState {
  /** A Skenario Tersimpan is shown: no cell can be selected. */
  readOnly: boolean;
  typed: ReadonlySet<string>;
  locked: ReadonlySet<string>;
  active?: string;
  select: (cell: WhatIfCell) => void;
  /** The figures the open TKDN entry moved, highlighted, by cellKey or offerTotalKey. */
  moved: ReadonlySet<string>;
}

/** The three cells of a row: Biaya Dalam Negeri, Biaya Luar Negeri and Biaya Total. */
type RowCells = (column: AmountColumn) => WhatIfCell;

/**
 * One amount. A figure added up from parts that are all zero is locked: only its parts can change.
 * A changed figure keeps its Titik Awal value under it, struck through; a typed one is tinted.
 */
function Cell({
  value,
  was,
  strong,
  cell,
  figure,
  table,
}: {
  value: string;
  was: string;
  strong?: boolean;
  /** Set when the Evaluator can type in this cell, unless it is locked. */
  cell?: WhatIfCell;
  /** The key of a figure without a cell, for the TKDN highlight. */
  figure?: string;
  table: TableState;
}) {
  const key = cell && cellKey(cell);
  const moved = table.moved.has(key ?? figure ?? "");
  const locked = !!key && table.locked.has(key);
  const editable = !!cell && !locked && !table.readOnly;
  const active = !!key && key === table.active;
  const className = [
    "what-if-cell",
    strong && "is-strong",
    locked && "is-locked",
    editable && "is-editable",
    key && table.typed.has(key) && "is-typed",
    active && "is-active",
    moved && "is-tkdn-moved",
  ]
    .filter(Boolean)
    .join(" ");
  const content = (
    <>
      <span>{locked ? "–" : amount(value)}</span>
      {compareDecimals(value, was) !== 0 && (
        <s className="what-if-was">
          <span className="sr-only">Titik Awal </span>
          {amount(was)}
        </s>
      )}
    </>
  );
  return (
    <td className={className}>
      {editable ? (
        <button type="button" aria-pressed={active} onClick={() => table.select(cell)}>
          {content}
        </button>
      ) : (
        content
      )}
    </td>
  );
}

/** Biaya Dalam Negeri, Biaya Luar Negeri, then Biaya Total. */
function Amounts({
  values,
  was,
  strong,
  cells,
  table,
}: {
  values: CostAmounts;
  was: CostAmounts;
  strong?: boolean;
  cells: RowCells;
  table: TableState;
}) {
  return (
    <>
      {(["domestic", "foreign", "total"] as const).map((column) => (
        <Cell
          key={column}
          value={values[column]}
          was={was[column]}
          strong={strong}
          cell={cells(column)}
          table={table}
        />
      ))}
    </>
  );
}

const subtotal =
  (section: CostSection): RowCells =>
  (column) => ({ kind: "subtotal", section, column });

function Group({
  label,
  section,
  form,
  start,
  totalLabel,
  table,
}: {
  label: string;
  section: CostSection;
  form: WhatIfForm;
  start: WhatIfForm;
  totalLabel: string;
  table: TableState;
}) {
  const total = section === "goods" ? "goodsTotal" : "servicesTotal";
  return (
    <>
      <tr className="what-if-group" data-tkdn-section={section}>
        <th scope="rowgroup" colSpan={4}>
          {label}
        </th>
      </tr>
      {form[section].map((item, index) => (
        <tr key={`${index}-${item.name}`}>
          <th scope="row" className="what-if-indent">
            {item.name}
          </th>
          <Amounts
            values={item}
            was={start[section][index]}
            cells={(column) => ({ kind: "line", section, index, column })}
            table={table}
          />
        </tr>
      ))}
      <tr className="what-if-subtotal">
        <th scope="row">{totalLabel}</th>
        <Amounts
          values={form[total]}
          was={start[total]}
          strong
          cells={subtotal(section)}
          table={table}
        />
      </tr>
    </>
  );
}

function FormTable({ vendor, table }: { vendor: WhatIfVendor; table: TableState }) {
  const { form, titikAwalForm: start } = vendor;
  return (
    <table className="what-if-table-a5" aria-label={`Form A5 ${vendor.name}`}>
      <thead>
        <tr>
          <th scope="col">Komponen Biaya</th>
          <th scope="col">Biaya Dalam Negeri</th>
          <th scope="col">Biaya Luar Negeri</th>
          <th scope="col">Biaya Total</th>
        </tr>
      </thead>
      <tbody>
        {form.withoutComponents ? (
          <>
            <tr className="what-if-subtotal" data-tkdn-section="goods">
              <th scope="row">Barang (HPB)</th>
              <Amounts
                values={form.goodsTotal}
                was={start.goodsTotal}
                strong
                cells={subtotal("goods")}
                table={table}
              />
            </tr>
            <tr className="what-if-subtotal" data-tkdn-section="services">
              <th scope="row">Jasa (HPJ)</th>
              <Amounts
                values={form.servicesTotal}
                was={start.servicesTotal}
                strong
                cells={subtotal("services")}
                table={table}
              />
            </tr>
          </>
        ) : (
          <>
            <Group
              label="Barang"
              section="goods"
              form={form}
              start={start}
              totalLabel="Sub jumlah barang (HPB)"
              table={table}
            />
            <Group
              label="Jasa"
              section="services"
              form={form}
              start={start}
              totalLabel="Sub jumlah jasa (HPJ)"
              table={table}
            />
          </>
        )}
        <tr className="what-if-subtotal what-if-combined">
          <th scope="row">Jumlah barang dan jasa</th>
          <Amounts
            values={form.combined}
            was={start.combined}
            strong
            cells={(column) => ({ kind: "combined", column })}
            table={table}
          />
        </tr>
        <tr>
          <th scope="row">Komponen Bukan Biaya (KNB)</th>
          <td className="what-if-cell is-void" />
          <td className="what-if-cell is-void" />
          <Cell value={form.knb} was={start.knb} cell={{ kind: "knb" }} table={table} />
        </tr>
        <tr className="what-if-offer-total">
          <th scope="row">Jumlah Nilai Penawaran</th>
          <td className="what-if-cell is-void" />
          <td className="what-if-cell is-void" />
          <Cell
            value={form.offerTotal}
            was={start.offerTotal}
            strong
            figure={offerTotalKey}
            table={table}
          />
        </tr>
      </tbody>
    </table>
  );
}

const columnNames: Record<AmountColumn, string> = {
  domestic: "Biaya Dalam Negeri",
  foreign: "Biaya Luar Negeri",
  total: "Biaya Total",
};

/** What a cell is, for the label of the rupiah field: "Biaya Total sub jumlah barang (HPB)". */
function cellLabel(form: WhatIfForm, cell: WhatIfCell) {
  if (cell.kind === "knb") return "Komponen Bukan Biaya (KNB)";
  const row =
    cell.kind === "combined"
      ? "jumlah barang dan jasa"
      : cell.kind === "subtotal"
        ? `${form.withoutComponents ? "" : "sub jumlah "}${cell.section === "goods" ? "barang (HPB)" : "jasa (HPJ)"}`
        : (form[cell.section][cell.index]?.name ?? "");
  return `${columnNames[cell.column]} ${row}`.trim();
}

/**
 * TKDN barang or jasa of the Vendor. In the simulation the whole card opens its TKDN entry, like a
 * Form A5 cell; a typed TKDN is tinted like a typed cell.
 */
function TkdnCard({
  kind,
  now,
  was,
  threshold,
  preference,
  active,
  typed,
  disabled,
  onOpen,
}: {
  kind: CostSection;
  now: WhatIfResult;
  was: WhatIfResult;
  threshold: string;
  preference: string;
  active: boolean;
  typed: boolean;
  /** Biaya Total of the section is Rp0: no TKDN can move it. */
  disabled: boolean;
  /** Unset on a Skenario Tersimpan: the card is read-only. */
  onOpen?: () => void;
}) {
  const word = kind === "goods" ? "barang" : "jasa";
  const reached = now.preference[kind];
  const flipped = reached !== was.preference[kind];
  const className = [
    "what-if-tkdn",
    onOpen && !disabled && "is-editable",
    typed && "is-typed",
    active && "is-active",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className={className} aria-label={`TKDN ${word}`}>
      {onOpen && (
        <button
          type="button"
          className="what-if-tkdn-open"
          aria-pressed={active}
          aria-label={`Ubah TKDN ${word}`}
          disabled={disabled}
          onClick={onOpen}
        />
      )}
      <div className="what-if-tkdn-head">
        <h3>TKDN {kind === "goods" ? "Barang" : "Jasa"}</h3>
        {flipped ? (
          <span className={`what-if-status-chip ${reached ? "is-good" : "is-bad"}`}>
            Preferensi {word} {reached ? "didapat" : "hilang"}
          </span>
        ) : reached ? (
          <span className="what-if-status-chip is-good">
            <Check size={12} weight="bold" aria-hidden="true" /> ≥ {pct(threshold)}
          </span>
        ) : (
          <span className="what-if-status-chip is-warn">&lt; {pct(threshold)}</span>
        )}
      </div>
      <strong className="what-if-tkdn-value">{percent(now.tkdn[kind])}</strong>
      <span className="what-if-tkdn-was">Titik Awal {percent(was.tkdn[kind])}</span>
      <span className="what-if-tkdn-rule">
        Ambang {pct(threshold)} · Preferensi {pct(preference)}
      </span>
    </section>
  );
}

export function WhatIfFormPanel({
  workspace,
  vendor,
  entries,
  readOnly,
  activeCell,
  activeTkdn,
  onProcurement,
  onVendor,
  onSelectCell,
  onSelectTkdn,
  onCloseTkdn,
  tkdnMoved,
  onEdit,
  onPercent,
  onEditTkdn,
  tkdnAdjust,
  tkdnOptions,
  onChooseTkdnAdjust,
  onResetCell,
  onResetTkdn,
  onResetVendor,
  onInvalid,
  children,
}: {
  workspace: WhatIfWorkspace;
  vendor: WhatIfVendor;
  entries: readonly WhatIfEntry[];
  /** A Skenario Tersimpan is shown: only the Vendor and the Harga Target rank can be chosen. */
  readOnly: boolean;
  activeCell?: WhatIfCell;
  /** The section whose TKDN entry is open in place of a cell's. */
  activeTkdn?: CostSection;
  onProcurement: (procurementId: string) => void;
  onVendor: (vendorId: string) => void;
  onSelectCell: (cell: WhatIfCell) => void;
  /** Opens the TKDN entry of a section, or closes it when it is the one open. */
  onSelectTkdn: (section: CostSection) => void;
  onCloseTkdn: () => void;
  /** The figures the open TKDN entry moved, by cellKey or offerTotalKey. */
  tkdnMoved: readonly string[];
  /** Returns why the amount was refused. */
  onEdit: (text: string) => string | undefined;
  /** Returns why the percent was refused. */
  onPercent: (percent: string) => string | undefined;
  /** Returns why the TKDN was refused. */
  onEditTkdn: (text: string) => string | undefined;
  /** "Yang menyesuaikan" of the open TKDN entry. */
  tkdnAdjust: TkdnAdjust;
  /** Its options for TKDN `text`, or the one typed before. */
  tkdnOptions: (text?: string) => TkdnOption[];
  /** Returns why the option was refused. */
  onChooseTkdnAdjust: (adjust: TkdnAdjust, text?: string) => string | undefined;
  onResetCell: () => void;
  onResetTkdn: () => void;
  onResetVendor: () => void;
  /** Whether the rupiah or percent field holds a refused value. */
  onInvalid: (invalid: boolean) => void;
  /** Shown under the TKDN cards: the Harga Target box. */
  children?: ReactNode;
}) {
  const timeParts = useWorkspaceTimeParts();
  const titikAwal = timeParts(workspace.titikAwal.createdAt);
  const was = workspace.titikAwal.results.find((row) => row.vendorId === vendor.id)!;
  const now = workspace.results.find((row) => row.vendorId === vendor.id)!;
  const edited = new Set(workspace.edits.map((edit) => edit.vendorId));
  const typed = new Set(vendor.typed);
  // A typed TKDN the edits before it no longer reach changed nothing, so it is not tinted.
  const tintedTkdn = (section: CostSection) =>
    typed.has(tkdnKey(section)) && !vendor.unreached.includes(tkdnKey(section));
  const activeKey = activeCell && cellKey(activeCell);
  const table: TableState = {
    readOnly,
    typed,
    locked: new Set(vendor.locked),
    active: activeKey,
    select: onSelectCell,
    moved: new Set(tkdnMoved),
  };

  // The edit panel sticks to the top of the Form A5 panel; once the table scrolls under it, a line
  // and a shadow mark the edge. The marker sits where the panel would be without sticking.
  const panel = useRef<HTMLElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const scroller = panel.current;
    if (!scroller) return;
    const measure = () =>
      setStuck(
        !!marker.current &&
          !!dock.current &&
          marker.current.getBoundingClientRect().top <
            dock.current.getBoundingClientRect().top - 0.5,
      );
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    return () => scroller.removeEventListener("scroll", measure);
  }, [vendor.id]);

  // When the TKDN entry opens or what adjusts changes, the section's rows scroll in right under
  // the docked panel, so the highlighted figures can be seen. Typing in the field does not scroll.
  useEffect(() => {
    if (!activeTkdn) return;
    const frame = requestAnimationFrame(() => {
      const scroller = panel.current;
      const box = dock.current;
      const first = scroller?.querySelector<HTMLElement>(`[data-tkdn-section="${activeTkdn}"]`);
      if (!scroller || !box || !first) return;
      // Stuck, the dock's top meets the panel's top edge: its offset cancels the padding.
      const below = scroller.getBoundingClientRect().top + box.offsetHeight + 8;
      scroller.scrollBy?.({ top: first.getBoundingClientRect().top - below, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTkdn, tkdnAdjust, vendor.id]);

  return (
    <aside className="what-if-form" aria-label="Form A5" ref={panel}>
      <h2 className="what-if-form-title">Form A5</h2>
      <div className="what-if-field">
        <span className="what-if-field-label">Pengadaan</span>
        <WhatIfPicker
          label="Pilih Pengadaan"
          searchLabel="Cari Pengadaan"
          disabled={readOnly}
          value={workspace.procurementId}
          onChange={onProcurement}
          items={entries.map(({ procurement, status }) => ({
            value: procurement.id,
            label: `${procurement.name} · ${procurement.number}`,
            note: status === "none" ? "Belum ada Hasil Evaluasi HEA" : undefined,
            disabled: status !== "ready",
          }))}
        />
      </div>
      <div className="what-if-field">
        <span className="what-if-field-label">Titik Awal</span>
        <div className="what-if-readonly">
          <ClockCounterClockwise size={18} aria-hidden="true" />
          <span>
            <strong>
              {titikAwal.date}, {titikAwal.time}
            </strong>
            <small>Hasil Evaluasi HEA</small>
          </span>
        </div>
      </div>
      <div className={`what-if-field${readOnly ? "" : " has-action"}`}>
        <span className="what-if-field-label">Vendor</span>
        <WhatIfPicker
          label="Pilih Vendor"
          searchLabel="Cari Vendor"
          value={vendor.id}
          onChange={onVendor}
          items={workspace.titikAwal.results.map((row) => ({
            value: row.vendorId,
            label: row.vendorName,
            marked: edited.has(row.vendorId),
          }))}
        />
        {!readOnly && (
          <button
            type="button"
            className="what-if-reset-vendor"
            disabled={!typed.size}
            onClick={() => {
              onResetVendor();
              // The button turns disabled; keep focus on the Vendor.
              requestAnimationFrame(() =>
                panel.current?.querySelector<HTMLElement>('[aria-label="Pilih Vendor"]')?.focus(),
              );
            }}
          >
            <ArrowCounterClockwise size={16} aria-hidden="true" /> Reset Vendor
          </button>
        )}
      </div>
      {vendor.form.withoutComponents && (
        <span className="what-if-status what-if-flag">Tanpa Komponen Biaya</span>
      )}
      {children}
      <div ref={marker} className="what-if-dock-marker" aria-hidden="true" />
      <div ref={dock} className={`what-if-dock${stuck ? " is-stuck" : ""}`}>
        {activeTkdn ? (
          <WhatIfTkdnPanel
            key={activeTkdn}
            section={activeTkdn}
            current={now.tkdn[activeTkdn]}
            titikAwal={was.tkdn[activeTkdn]}
            typed={typed.has(tkdnKey(activeTkdn))}
            adjust={tkdnAdjust}
            options={tkdnOptions}
            onEdit={onEditTkdn}
            onChoose={onChooseTkdnAdjust}
            onReset={onResetTkdn}
            onInvalid={onInvalid}
            onDone={() =>
              panel.current?.querySelector<HTMLElement>(".what-if-tkdn.is-active > button")?.focus()
            }
            onClose={onCloseTkdn}
          />
        ) : (
          <WhatIfEditPanel
            cell={activeCell}
            label={activeCell && cellLabel(vendor.form, activeCell)}
            value={activeCell && cellValue(vendor.form, activeCell)}
            titikAwal={activeCell && cellValue(vendor.titikAwalForm, activeCell)}
            typed={!!activeKey && typed.has(activeKey)}
            onEdit={onEdit}
            onPercent={onPercent}
            onReset={onResetCell}
            onInvalid={onInvalid}
            onDone={() =>
              panel.current?.querySelector<HTMLElement>(".what-if-cell.is-active > button")?.focus()
            }
          />
        )}
      </div>
      <FormTable vendor={vendor} table={table} />
      <div className="what-if-tkdn-row">
        <TkdnCard
          kind="goods"
          now={now}
          was={was}
          threshold={workspace.thresholds.goods}
          preference={workspace.preferences.goods}
          active={activeTkdn === "goods"}
          typed={tintedTkdn("goods")}
          disabled={compareDecimals(vendor.form.goodsTotal.total, "0") === 0}
          onOpen={readOnly ? undefined : () => onSelectTkdn("goods")}
        />
        <TkdnCard
          kind="services"
          now={now}
          was={was}
          threshold={workspace.thresholds.services}
          preference={workspace.preferences.services}
          active={activeTkdn === "services"}
          typed={tintedTkdn("services")}
          disabled={compareDecimals(vendor.form.servicesTotal.total, "0") === 0}
          onOpen={readOnly ? undefined : () => onSelectTkdn("services")}
        />
      </div>
    </aside>
  );
}
