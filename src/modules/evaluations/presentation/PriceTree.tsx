import { useEffect, useMemo, useRef, useState } from "react";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ArrowsInLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsInLineVertical";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { roundedMoney } from "../../../shared/formatting/display";
import type { ResultRow } from "../domain/models";
import {
  buildPriceTree,
  filterPriceTree,
  type PriceNode,
  type PriceTreeFilter,
} from "../application/price-tree";
import "./price-tree.css";

type Status = NonNullable<PriceTreeFilter["status"]> | "ALL";
type Category = NonNullable<PriceTreeFilter["category"]> | "ALL";

/** Display only: the stored ratio keeps every digit; 1.1277… reads as 112,8%. */
const percent = (ratio: string) =>
  `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(Number(ratio) * 100)}%`;

const statusLabel = (row: ResultRow) =>
  row.classification === "TIMPANG" ? "Timpang" : "Tidak timpang";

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
    <div className="price-tree-segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function PartCell({ part, label }: { part?: ResultRow; label: string }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const lastPointer = useRef("");
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!pinned) return;
    const close = (event: PointerEvent) => {
      if (wrap.current?.contains(event.target as Node)) return;
      setPinned(false);
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [pinned]);
  const schedule = (next: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), delay);
  };
  return (
    <div className="price-tree-cell" data-label={label}>
      {part ? (
        <div className="price-tree-cell-main">
          <span
            className="price-tree-status-wrap"
            ref={wrap}
            onPointerDown={(event) => (lastPointer.current = event.pointerType)}
            onPointerEnter={(event) => event.pointerType === "mouse" && schedule(true, 150)}
            onPointerLeave={(event) => event.pointerType === "mouse" && schedule(false, 100)}
            onFocus={() => schedule(true, 0)}
            onBlur={() => schedule(false, 0)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && open) {
                event.stopPropagation();
                schedule(false, 0);
              }
            }}
          >
            <button
              type="button"
              className="price-tree-status"
              data-status={part.classification}
              aria-expanded={open}
              onClick={() => {
                // A mouse uses hover; a tap (touch or pen) has no hover, so it toggles the detail.
                if (lastPointer.current === "" || lastPointer.current === "mouse") return;
                window.clearTimeout(timer.current);
                setPinned(!pinned);
                setOpen(!pinned);
              }}
            >
              {statusLabel(part)}
            </button>
            {open ? (
              <dl
                className="price-tree-detail"
                role="tooltip"
                aria-label={`Rincian harga ${label}`}
              >
                <dt>Satuan</dt>
                <dd>{part.unit || "—"}</dd>
                <dt>OE</dt>
                <dd>{roundedMoney(part.oe)}</dd>
                <dt>Penawaran</dt>
                <dd>{roundedMoney(part.offer)}</dd>
              </dl>
            ) : null}
          </span>
          <span className="price-tree-percent">
            {part.percentageAgainstOE ? percent(part.percentageAgainstOE) : "—"}
          </span>
        </div>
      ) : (
        <span className="price-tree-none" aria-label={`Tidak ada komponen ${label}`}>
          —
        </span>
      )}
    </div>
  );
}

function Branch({
  node,
  depth,
  open,
  toggle,
  forceOpen,
}: {
  node: PriceNode;
  depth: number;
  open: Set<string>;
  toggle: (id: string) => void;
  forceOpen: boolean;
}) {
  const expandable = node.children.length > 0 || node.notes.length > 0;
  const expanded = forceOpen || open.has(node.id);
  return (
    <li role="none">
      <div
        className="price-tree-row"
        data-kind={node.kind}
        style={{ paddingLeft: `${12 + depth * 22}px` }}
      >
        <div className="price-tree-main">
          <button
            type="button"
            className="price-tree-toggle"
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
            {node.row.number ? <span className="price-tree-number">{node.row.number}</span> : null}
            <span className="price-tree-title">{node.row.description}</span>
          </button>
          {expanded && node.notes.length > 0 ? (
            <ul className="price-tree-notes">
              {node.notes.map((note, index) => (
                <li key={index}>{note.description}</li>
              ))}
            </ul>
          ) : null}
        </div>
        {node.parts.length > 0 ? (
          <>
            <PartCell
              part={node.parts.find((part) => part.category === "MATERIAL")}
              label="Material"
            />
            <PartCell part={node.parts.find((part) => part.category === "SERVICE")} label="Jasa" />
          </>
        ) : node.counts.components ? (
          <span className="price-tree-summary">
            {node.counts.components} item · {node.counts.unequal} timpang
          </span>
        ) : null}
      </div>
      {expanded && node.children.length > 0 ? (
        <ul role="group">
          {node.children.map((child) => (
            <Branch
              key={child.id}
              node={child}
              depth={depth + 1}
              open={open}
              toggle={toggle}
              forceOpen={forceOpen}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Reads like the workbook's "uraian pekerjaan": Kelompok fold, Item Pekerjaan show their status. */
export function PriceTree({ rows }: { rows: ResultRow[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("ALL");
  const [category, setCategory] = useState<Category>("ALL");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const full = useMemo(() => buildPriceTree(rows), [rows]);
  const filtering = Boolean(query.trim()) || status !== "ALL" || category !== "ALL";
  const tree = useMemo(
    () =>
      filtering
        ? filterPriceTree(full, {
            query,
            status: status === "ALL" ? undefined : status,
            category: category === "ALL" ? undefined : category,
          })
        : full,
    [full, filtering, query, status, category],
  );
  const expandableIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (nodes: PriceNode[]) =>
      nodes.forEach((node) => {
        if (node.children.length || node.notes.length) ids.push(node.id);
        walk(node.children);
      });
    walk(full);
    return ids;
  }, [full]);
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allOpen = expandableIds.length > 0 && expandableIds.every((id) => open.has(id));
  return (
    <section className="panel price-tree" aria-label="Rincian item Harga Timpang">
      <div className="panel-header">
        <h2>Rincian item</h2>
        <button
          type="button"
          className="btn small"
          onClick={() => setOpen(allOpen ? new Set() : new Set(expandableIds))}
        >
          {allOpen ? (
            <ArrowsInLineVertical size={16} aria-hidden="true" />
          ) : (
            <ArrowsOutLineVertical size={16} aria-hidden="true" />
          )}
          {allOpen ? "Ciutkan semua" : "Buka semua"}
        </button>
      </div>
      <div className="price-tree-controls">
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
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            ["ALL", "Semua"],
            ["TIMPANG", "Timpang"],
            ["TIDAK_TIMPANG", "Tidak timpang"],
          ]}
        />
        <Segmented
          label="Kategori"
          value={category}
          onChange={setCategory}
          options={[
            ["ALL", "Material & Jasa"],
            ["MATERIAL", "Material"],
            ["SERVICE", "Jasa"],
          ]}
        />
      </div>
      {tree.length ? (
        <div className="price-tree-scroll">
          <div className="price-tree-head" aria-hidden="true">
            <span>Uraian pekerjaan</span>
            <span>Material</span>
            <span>Jasa</span>
          </div>
          <ul className="price-tree-list" role="tree" aria-label="Daftar item">
            {tree.map((node) => (
              <Branch
                key={node.id}
                node={node}
                depth={0}
                open={open}
                toggle={toggle}
                forceOpen={filtering}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className="price-tree-empty">Tidak ada item yang cocok.</p>
      )}
    </section>
  );
}
