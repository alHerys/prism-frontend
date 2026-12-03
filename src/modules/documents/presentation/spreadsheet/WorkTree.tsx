import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { ArrowsInLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsInLineVertical";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { money } from "../../../../shared/formatting/display";
import { editableSpreadsheetFields, parseSpreadsheetMoney } from "../../domain/spreadsheet";
import type {
  SpreadsheetAmount,
  SpreadsheetField,
  SpreadsheetRow,
  SpreadsheetSheet,
} from "../../domain/spreadsheet";
import {
  spreadsheetCellInput,
  spreadsheetCellKey,
} from "../../application/spreadsheet/spreadsheet-draft";
import {
  buildWorkTree,
  filterWorkTree,
  workTreeCounts,
  type ShowRows,
  type WorkNode,
} from "./work-tree";
import { Segmented } from "./Segmented";
import "./work-tree.css";

/** What Mode Edit gives the tree: the draft of the review and where it goes. */
export interface WorkTreeEditing {
  draft: Readonly<Record<string, string>>;
  /** Cells whose draft differs from the sheet. */
  changed: ReadonlySet<string>;
  issues: readonly { rowId: string; field: SpreadsheetField; message: string }[];
  busy: boolean;
  change: (rowId: string, field: SpreadsheetField, value: string | undefined) => void;
}

/** A cell to open and focus, such as the first invalid one when saving; a new token asks again. */
export interface WorkTreeAttention {
  rowId: string;
  field: SpreadsheetField;
  token: number;
}

const fieldLabels: Record<SpreadsheetField, string> = {
  description: "Uraian Pekerjaan",
  material: "Jumlah Harga Material",
  services: "Jumlah Harga Jasa",
  combined: "Jumlah Harga Gabungan",
};

// Enter moves down one column; a Harga Gabungan sits under Material.
const columns: Record<SpreadsheetField, string> = {
  description: "description",
  material: "material",
  services: "services",
  combined: "material",
};

/**
 * A row with work under it folds, and so does a Kelompok with Keterangan Pekerjaan, which fold with
 * it. The Keterangan of an Item Pekerjaan always show.
 */
const notesFold = (node: WorkNode) => node.kind === "GROUP" && node.notes.length > 0;
const folds = (node: WorkNode) => node.children.length > 0 || notesFold(node);

const expandableIds = (nodes: WorkNode[]): string[] =>
  nodes.flatMap((node) => [...(folds(node) ? [node.id] : []), ...expandableIds(node.children)]);

const noIds: ReadonlySet<string> = new Set();

const flip = (ids: ReadonlySet<string>, id: string) => {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
};

const read = (cell: { state: string; value: string | null } | undefined) =>
  cell?.state === "VALUE" && cell.value !== null ? cell.value : undefined;

/** A decimal rounded half up to `places` decimals, as its whole part and its decimals. */
function roundedParts(value: string, places: number) {
  const [whole, fraction = ""] = value.split(".");
  let scaled = BigInt(whole + fraction.padEnd(places, "0").slice(0, places));
  if ((fraction[places] ?? "0") >= "5") scaled++;
  const digits = scaled.toString().padStart(places + 1, "0");
  return {
    integer: places ? digits.slice(0, -places) : digits,
    decimals: places ? digits.slice(-places) : "",
  };
}

/**
 * A Jumlah as the workbook shows it: rounded (half up) to the decimals of its format, none when
 * it has no format, a fraction of zeros left out, and zero as a dash. Display only; the value read
 * is untouched.
 */
function rupiah(value: string, format = { decimalPlaces: 0, zeroAsDash: true }): string {
  if (/^0+$/.test(value.replace(".", "")) && format.zeroAsDash) return "-";
  const { integer, decimals } = roundedParts(value, format.decimalPlaces);
  // A fraction of zeros says nothing in a Jumlah: 274.855.500,00 shows as 274.855.500.
  return money(integer) + (/[1-9]/.test(decimals) ? "," + decimals : "");
}

const price = (amount: SpreadsheetAmount | undefined) => {
  const value = read(amount);
  return value === undefined ? "—" : rupiah(value, amount?.format);
};

/**
 * A Volume rounded half up to two decimals, zeros after them left out: 527.8815765 shows as 527,88
 * and 1240.50 as 1.240,5. Display only; the value read is untouched.
 */
const quantity = (amount: SpreadsheetAmount | undefined) => {
  const value = read(amount);
  if (value === undefined) return "—";
  const { integer, decimals } = roundedParts(value, 2);
  const fraction = decimals.replace(/0+$/, "");
  // Digits and dots only: the same grouping as Rupiah, without the currency.
  return money(integer).replace(/^Rp/, "") + (fraction ? "," + fraction : "");
};

/** A typed amount as it reads once typing stops; an invalid one stays as typed. */
const typed = (raw: string, format?: SpreadsheetAmount["format"]) => {
  try {
    const value = parseSpreadsheetMoney(raw);
    return value === null ? "" : rupiah(value, format);
  } catch {
    return raw;
  }
};

type AmountField = Exclude<SpreadsheetField, "description">;

const amountFields = (row: SpreadsheetRow): AmountField[] =>
  editableSpreadsheetFields(row).filter((field): field is AmountField => field !== "description");

/**
 * The Jumlah a row can be edited in. A Kelompok Pekerjaan only gets a box for a figure of its own,
 * read, unread or typed.
 */
const editableAmounts = (node: WorkNode, editing: WorkTreeEditing) =>
  amountFields(node.row).filter(
    (field) =>
      node.kind !== "GROUP" ||
      node.row[field]?.state !== "BLANK" ||
      editing.draft[spreadsheetCellKey(node.row.id, field)] !== undefined,
  );

function Checks({ checks }: { checks: string[] }) {
  return checks.length ? (
    <span className="work-tree-checks">
      {checks.map((check) => (
        <span key={check} className="work-tree-status">
          {check}
        </span>
      ))}
    </span>
  ) : null;
}

/** Focuses the next box up or down in the same column, through what the tree shows. */
function moveInColumn(from: HTMLElement, step: 1 | -1) {
  const tree = from.closest(".work-tree-list");
  if (!tree) return;
  const cells = [...tree.querySelectorAll<HTMLElement>(`[data-column="${from.dataset.column}"]`)];
  cells[cells.indexOf(from) + step]?.focus();
}

/** One Uraian or Jumlah box of Mode Edit: Rupiah while it rests, the figure as typed in focus. */
function EditBox({
  row,
  field,
  editing,
}: {
  row: SpreadsheetRow;
  field: SpreadsheetField;
  editing: WorkTreeEditing;
}) {
  const key = spreadsheetCellKey(row.id, field);
  const draft = editing.draft[key];
  const raw = draft ?? spreadsheetCellInput(row, field);
  const [focused, setFocused] = useState(false);
  // The draft when the box was entered: Esc goes back to it.
  const before = useRef<string | undefined>(undefined);
  const amount = useRef<HTMLInputElement>(null);
  // The figure as typed replaces the Rupiah text on focus; select it, so typing replaces it whole.
  useLayoutEffect(() => {
    if (focused) amount.current?.select();
  }, [focused]);
  const issue = editing.issues.find((entry) => entry.rowId === row.id && entry.field === field);
  const unread =
    field === "description"
      ? Boolean(row.descriptionUnavailable)
      : row[field]?.state === "UNAVAILABLE";
  // What the reader could not read waits quietly until the box is entered or a value is typed.
  const message = issue && (draft !== undefined || focused) ? issue.message : undefined;
  const errorId = `work-tree-error-${row.sourceRow}-${field}`;
  const props = {
    "aria-label": `${fieldLabels[field]} ${row.number || `baris ${row.sourceRow}`}`,
    "aria-invalid": Boolean(issue),
    "aria-describedby": message ? errorId : undefined,
    "data-cell": key,
    "data-column": columns[field],
    placeholder: issue && unread ? "Belum tersedia" : undefined,
    readOnly: editing.busy,
    onFocus: () => {
      before.current = draft;
      setFocused(true);
    },
    onBlur: () => setFocused(false),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        editing.change(row.id, field, before.current);
      } else if (event.key === "Enter" && !event.altKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        moveInColumn(event.currentTarget, event.shiftKey ? -1 : 1);
      }
    },
  };
  return (
    <>
      {field === "description" ? (
        <textarea
          {...props}
          className="work-tree-input"
          rows={1}
          value={raw}
          onChange={(event) => editing.change(row.id, field, event.target.value)}
        />
      ) : (
        <input
          {...props}
          ref={amount}
          className="work-tree-input work-tree-amount"
          inputMode="decimal"
          autoComplete="off"
          value={focused ? raw : typed(raw, row[field]?.format)}
          onChange={(event) => editing.change(row.id, field, event.target.value)}
        />
      )}
      {unread && field !== "description" && draft === undefined && (
        <button
          type="button"
          className="inline-link work-tree-blank"
          disabled={editing.busy}
          onClick={() => editing.change(row.id, field, "")}
        >
          Tandai kosong
        </button>
      )}
      {message && (
        <span className="work-tree-error" id={errorId}>
          {message}
        </span>
      )}
    </>
  );
}

/** A value cell of a row: changed cells are marked in Mode Edit. */
function Cell({
  row,
  field,
  editing,
  className,
  children,
}: {
  row: SpreadsheetRow;
  field: SpreadsheetField;
  editing?: WorkTreeEditing;
  className: string;
  children: ReactNode;
}) {
  const changed = editing?.changed.has(spreadsheetCellKey(row.id, field));
  return (
    <span
      className={`${className}${changed ? " is-changed" : ""}`}
      data-field={field}
      data-changed={changed || undefined}
    >
      {children}
    </span>
  );
}

/** Jumlah Material and Jasa, or one Harga Gabungan across both columns. */
function Amounts({
  row,
  editing,
  editable,
}: {
  row: SpreadsheetRow;
  editing?: WorkTreeEditing;
  editable: readonly AmountField[];
}) {
  const shown: AmountField[] = row.scope === "COMBINED" ? ["combined"] : ["material", "services"];
  return (
    <>
      {shown.map((field) => (
        <Cell
          key={field}
          row={row}
          field={field}
          editing={editing}
          className={`work-tree-cell work-tree-amount${field === "combined" ? " work-tree-combined" : ""}${editing && editable.includes(field) ? " has-input" : ""}`}
        >
          {editing && editable.includes(field) ? (
            <EditBox row={row} field={field} editing={editing} />
          ) : (
            price(row[field])
          )}
        </Cell>
      ))}
    </>
  );
}

function Uraian({ row, editing }: { row: SpreadsheetRow; editing?: WorkTreeEditing }) {
  return editing ? (
    <Cell row={row} field="description" editing={editing} className="work-tree-uraian">
      <EditBox row={row} field="description" editing={editing} />
    </Cell>
  ) : (
    <span className="work-tree-title" data-field="description">
      {row.description}
    </span>
  );
}

function Branch({
  node,
  depth,
  isOpen,
  toggle,
  editing,
}: {
  node: WorkNode;
  depth: number;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  editing?: WorkTreeEditing;
}) {
  const expandable = folds(node);
  const expanded = expandable && isOpen(node.id);
  const editable = editing ? editableAmounts(node, editing) : [];
  return (
    <li role="none">
      <div
        className="work-tree-row"
        data-kind={node.kind}
        data-top={depth === 0 || undefined}
        data-source-row={node.row.sourceRow}
        style={{ paddingLeft: `${12 + depth * 22}px` }}
      >
        <div className="work-tree-main">
          <div className="work-tree-heading">
            <button
              type="button"
              className="work-tree-toggle"
              role="treeitem"
              aria-expanded={expandable ? expanded : undefined}
              aria-level={depth + 1}
              // In Mode Edit the uraian is a box of its own beside the toggle.
              aria-label={
                editing
                  ? `${node.row.number} ${editing.draft[spreadsheetCellKey(node.row.id, "description")] ?? node.row.description}`.trim()
                  : undefined
              }
              disabled={!expandable}
              onClick={() => toggle(node.id)}
            >
              <CaretRight
                size={14}
                aria-hidden="true"
                data-open={expanded}
                style={{ visibility: expandable ? "visible" : "hidden" }}
              />
              {node.row.number ? <span className="work-tree-number">{node.row.number}</span> : null}
              {editing ? null : <Uraian row={node.row} />}
            </button>
            {editing ? <Uraian row={node.row} editing={editing} /> : null}
          </div>
          <Checks checks={node.checks} />
          {node.notes.length > 0 && (expanded || !notesFold(node)) ? (
            <ul className="work-tree-notes">
              {node.notes.map((note) => (
                <li key={note.row.id} data-source-row={note.row.sourceRow}>
                  <Uraian row={note.row} editing={editing} />
                  <Checks checks={note.checks} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {node.kind === "GROUP" ? (
          <>
            <span className={`work-tree-summary${editable.length ? " is-short" : ""}`}>
              {node.counts.items} item
              {node.counts.checks ? ` · ${node.counts.checks} perlu dicek` : ""}
            </span>
            {editable.length ? (
              <Amounts row={node.row} editing={editing} editable={editable} />
            ) : null}
          </>
        ) : node.kind === "SUM" ? (
          <>
            <span className="work-tree-cell work-tree-sum-gap" />
            <Amounts row={node.row} editing={editing} editable={editable} />
          </>
        ) : (
          <>
            <span className="work-tree-cell">{read(node.row.unit) ?? "—"}</span>
            <span className="work-tree-cell work-tree-amount">{quantity(node.row.volume)}</span>
            <Amounts row={node.row} editing={editing} editable={editable} />
          </>
        )}
      </div>
      {expanded && node.children.length > 0 ? (
        <ul role="group">
          {node.children.map((child) => (
            <Branch
              key={child.id}
              node={child}
              depth={depth + 1}
              isOpen={isOpen}
              toggle={toggle}
              editing={editing}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The uraian pekerjaan of one OE or Rincian Penawaran sheet. With `editing`, its Uraian and Jumlah
 * are boxes to correct in place.
 */
export function WorkTree({
  sheet,
  editing,
  attention,
}: {
  sheet: SpreadsheetSheet;
  editing?: WorkTreeEditing;
  attention?: WorkTreeAttention;
}) {
  // Another sheet starts fresh: its Bab open, no search, no filter. Row ids name their sheet.
  return (
    <SheetTree
      key={`${sheet.id}|${sheet.rows[0]?.id ?? ""}`}
      sheet={sheet}
      editing={editing}
      attention={attention}
    />
  );
}

function SheetTree({
  sheet,
  editing,
  attention,
}: {
  sheet: SpreadsheetSheet;
  editing?: WorkTreeEditing;
  attention?: WorkTreeAttention;
}) {
  const full = useMemo(() => buildWorkTree(sheet), [sheet]);
  const totals = useMemo(() => workTreeCounts(full), [full]);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<ShowRows>("ALL");
  // Everything is open at first, like a workbook read top to bottom.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(expandableIds(full)));
  // A cell asked for is shown whatever the search, the filter and the folds hid, then focused.
  const [revealed, setRevealed] = useState(attention?.token);
  const [focusing, setFocusing] = useState<WorkTreeAttention>();
  if (attention && attention.token !== revealed) {
    setRevealed(attention.token);
    setQuery("");
    setShow("ALL");
    const parents = new Map(sheet.rows.map((row) => [row.id, row.parentId]));
    const above: string[] = [];
    for (let id = parents.get(attention.rowId); id && !above.includes(id); id = parents.get(id))
      above.push(id);
    setOpen((current) => new Set([...current, ...above]));
    setFocusing(attention);
  }
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!focusing) return;
    const key = spreadsheetCellKey(focusing.rowId, focusing.field);
    // Wait for a leave dialog to give focus back before taking it.
    const timer = window.setTimeout(() => {
      const box = [...(list.current?.querySelectorAll<HTMLElement>("[data-cell]") ?? [])].find(
        (node) => node.dataset.cell === key,
      );
      box?.focus({ preventScroll: true });
      box?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [focusing]);
  const filtering = Boolean(query.trim()) || show !== "ALL";
  const tree = useMemo(
    () => (filtering ? filterWorkTree(full, { query, checks: show === "CHECK" }) : full),
    [full, filtering, query, show],
  );
  // A filter opens everything it keeps; folds made under it stay with that filter only.
  const filterKey = filtering ? JSON.stringify([query.trim().toLowerCase(), show]) : "";
  const [folded, setFolded] = useState({ key: "", ids: noIds });
  const foldedIds = folded.key === filterKey ? folded.ids : noIds;
  const expandable = useMemo(() => expandableIds(tree), [tree]);
  const isOpen = (id: string) => (filtering ? !foldedIds.has(id) : open.has(id));
  const toggle = (id: string) =>
    filtering
      ? setFolded({ key: filterKey, ids: flip(foldedIds, id) })
      : setOpen((current) => flip(current, id));
  const openAll = () =>
    filtering ? setFolded({ key: filterKey, ids: noIds }) : setOpen(new Set(expandable));
  const foldAll = () =>
    filtering ? setFolded({ key: filterKey, ids: new Set(expandable) }) : setOpen(noIds);
  return (
    <section className="work-tree" aria-label="Rincian item">
      <div className="work-tree-controls">
        <label className="search">
          <MagnifyingGlass aria-hidden="true" />
          <input
            aria-label="Cari item"
            placeholder="Cari nomor atau uraian"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <Segmented
          label="Tampilkan"
          value={show}
          onChange={setShow}
          options={[
            ["ALL", `Semua ${totals.items}`],
            ["CHECK", `Perlu dicek ${totals.checks}`],
          ]}
        />
        <div className="work-tree-fold">
          <button
            type="button"
            className="btn small quiet"
            disabled={expandable.every(isOpen)}
            onClick={openAll}
          >
            <ArrowsOutLineVertical size={16} aria-hidden="true" />
            Buka semua
          </button>
          <button
            type="button"
            className="btn small quiet"
            disabled={!expandable.some(isOpen)}
            onClick={foldAll}
          >
            <ArrowsInLineVertical size={16} aria-hidden="true" />
            Ciutkan semua
          </button>
        </div>
      </div>
      {tree.length ? (
        <div className="work-tree-scroll">
          <div className="work-tree-head" aria-hidden="true">
            <span>Uraian pekerjaan</span>
            <span>Satuan</span>
            <span>Volume</span>
            <span>Jumlah Material</span>
            <span>Jumlah Jasa</span>
          </div>
          <ul
            ref={list}
            className="work-tree-list"
            role="tree"
            aria-label="Daftar item"
            data-editing={editing ? true : undefined}
          >
            {tree.map((node) => (
              <Branch
                key={node.id}
                node={node}
                depth={0}
                isOpen={isOpen}
                toggle={toggle}
                editing={editing}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className="work-tree-empty">Tidak ada item yang cocok.</p>
      )}
    </section>
  );
}
