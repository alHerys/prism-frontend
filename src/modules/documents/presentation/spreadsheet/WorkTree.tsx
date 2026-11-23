import { useMemo, useState } from "react";
import { ArrowsInLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsInLineVertical";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { money } from "../../../../shared/formatting/display";
import type { SpreadsheetAmount, SpreadsheetSheet } from "../../domain/spreadsheet";
import { buildWorkTree, filterWorkTree, workTreeCounts, type WorkNode } from "./work-tree";
import "./work-tree.css";

type Show = "ALL" | "CHECK";
type Side = "ALL" | "material" | "services";

const expandableIds = (nodes: WorkNode[]): string[] =>
  nodes.flatMap((node) => [
    ...(node.children.length || node.notes.length ? [node.id] : []),
    ...expandableIds(node.children),
  ]);

const noIds: ReadonlySet<string> = new Set();

const flip = (ids: ReadonlySet<string>, id: string) => {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
};

const read = (cell: { state: string; value: string | null } | undefined) =>
  cell?.state === "VALUE" && cell.value !== null ? cell.value : undefined;

const price = (amount: SpreadsheetAmount | undefined) => {
  const value = read(amount);
  return value === undefined ? "—" : money(value);
};

/** Exact as read: 1240.5 shows as 1.240,5. */
const quantity = (amount: SpreadsheetAmount | undefined) => {
  const value = read(amount);
  if (value === undefined) return "—";
  // Digits and dots only: the same grouping as Rupiah, without the currency.
  return money(value).replace(/^Rp/, "");
};

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div className="work-tree-segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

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

function Branch({
  node,
  depth,
  isOpen,
  toggle,
  side,
}: {
  node: WorkNode;
  depth: number;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  side: Side;
}) {
  const expandable = node.children.length > 0 || node.notes.length > 0;
  const expanded = expandable && isOpen(node.id);
  return (
    <li role="none">
      <div
        className="work-tree-row"
        data-kind={node.kind}
        data-top={depth === 0 || undefined}
        style={{ paddingLeft: `${12 + depth * 22}px` }}
      >
        <div className="work-tree-main">
          <button
            type="button"
            className="work-tree-toggle"
            role="treeitem"
            aria-expanded={expandable ? expanded : undefined}
            aria-level={depth + 1}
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
            <span className="work-tree-title">{node.row.description}</span>
          </button>
          <Checks checks={node.checks} />
          {expanded && node.notes.length > 0 ? (
            <ul className="work-tree-notes">
              {node.notes.map((note) => (
                <li key={note.row.id}>
                  {note.row.description}
                  <Checks checks={note.checks} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {node.kind === "GROUP" ? (
          <span className="work-tree-summary">
            {node.counts.items} item
            {node.counts.checks ? ` · ${node.counts.checks} perlu dicek` : ""}
          </span>
        ) : (
          <>
            <span className="work-tree-cell">{read(node.row.unit) ?? "—"}</span>
            <span className="work-tree-cell work-tree-amount">{quantity(node.row.volume)}</span>
            <span
              className="work-tree-cell work-tree-amount"
              data-dim={side === "services" || undefined}
            >
              {price(node.row.unitPrice?.material)}
            </span>
            <span
              className="work-tree-cell work-tree-amount"
              data-dim={side === "material" || undefined}
            >
              {price(node.row.unitPrice?.services)}
            </span>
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
              side={side}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** The uraian pekerjaan of one OE or Rincian Penawaran sheet, read only. */
export function WorkTree({ sheet }: { sheet: SpreadsheetSheet }) {
  // Another sheet starts fresh: its Bab open, no search, no filter. Row ids name their sheet.
  return <SheetTree key={`${sheet.id}|${sheet.rows[0]?.id ?? ""}`} sheet={sheet} />;
}

function SheetTree({ sheet }: { sheet: SpreadsheetSheet }) {
  const full = useMemo(() => buildWorkTree(sheet), [sheet]);
  const totals = useMemo(() => workTreeCounts(full), [full]);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("ALL");
  const [side, setSide] = useState<Side>("ALL");
  // Everything is open at first, like a workbook read top to bottom.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(expandableIds(full)));
  const filtering = Boolean(query.trim()) || show !== "ALL" || side !== "ALL";
  const tree = useMemo(
    () =>
      filtering
        ? filterWorkTree(full, {
            query,
            checks: show === "CHECK",
            side: side === "ALL" ? undefined : side,
          })
        : full,
    [full, filtering, query, show, side],
  );
  // A filter opens everything it keeps; folds made under it stay with that filter only.
  const filterKey = filtering ? JSON.stringify([query.trim().toLowerCase(), show, side]) : "";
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
        <Segmented
          label="Kategori"
          value={side}
          onChange={setSide}
          options={[
            ["ALL", "Material & Jasa"],
            ["material", "Material"],
            ["services", "Jasa"],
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
            <span>Material</span>
            <span>Jasa</span>
          </div>
          <ul className="work-tree-list" role="tree" aria-label="Daftar item">
            {tree.map((node) => (
              <Branch
                key={node.id}
                node={node}
                depth={0}
                isOpen={isOpen}
                toggle={toggle}
                side={side}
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
