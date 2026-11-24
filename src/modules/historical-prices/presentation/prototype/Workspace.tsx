// PROTOTYPE — throwaway. OE Workspace with four ways to add work when the pointer is on a row.
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowsInLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsInLineVertical";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { FloppyDisk } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import { Info } from "@phosphor-icons/react/dist/csr/Info";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Fragment, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { FunctionChip } from "../../../../shared/ui/function-accent";
import { Modal } from "../../../../shared/ui/modal";
import { useToast } from "../../../../shared/ui/toast-provider";
import {
  UNITS,
  childrenOf,
  flatten,
  insertNode,
  newId,
  oeStatusLabel,
  oeStatusTone,
  previewNumber,
  rupiah,
  slotAfter,
  summary,
  updateNode,
  type OeNode,
  type PricedNode,
  type ProtoProcurement,
} from "./data";

export type AddMode = "A" | "B" | "C" | "D";

interface AddDraft {
  kind: "item" | "group";
  parentId: string | null;
  index: number;
  description: string;
  quantity: string;
  unit: string;
}

const TOP = "__top__";

export function Workspace({
  procurement,
  choices,
  mode,
  onChange,
  onBack,
  onSwitch,
  onDiscard,
}: {
  procurement: ProtoProcurement;
  choices: ProtoProcurement[];
  mode: AddMode;
  onChange: (tree: OeNode[], status: ProtoProcurement["status"]) => void;
  onBack: () => void;
  onSwitch: (id: string) => void;
  onDiscard: () => void;
}) {
  const toast = useToast();
  const tree = procurement.tree;
  const readOnly = procurement.status === "done";
  const rows = useMemo(() => flatten(tree), [tree]);
  const totals = summary(rows);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<AddDraft | null>(null);
  const [confirm, setConfirm] = useState<"finish" | "discard" | null>(null);

  const setTree = (next: OeNode[]) =>
    onChange(next, procurement.status === "none" ? "draft" : procurement.status);

  const parentOf = useMemo(() => new Map(rows.map((r) => [r.node.id, r.parentId])), [rows]);
  const hiddenByCollapse = (row: PricedNode) => {
    let p = row.parentId;
    while (p) {
      if (collapsed.has(p)) return true;
      p = parentOf.get(p) ?? null;
    }
    return false;
  };
  const q = query.trim().toLocaleLowerCase("id-ID");
  const matches = (r: PricedNode) =>
    r.number.toLocaleLowerCase("id-ID").startsWith(q) ||
    r.node.description.toLocaleLowerCase("id-ID").includes(q);
  const visible = q
    ? rows.filter((r) => {
        if (matches(r)) return true;
        // Keep groups that hold a match, so the number path stays readable.
        return rows.some((m) => {
          if (!matches(m)) return false;
          let p = m.parentId;
          while (p) {
            if (p === r.node.id) return true;
            p = parentOf.get(p) ?? null;
          }
          return false;
        });
      })
    : rows.filter((r) => !hiddenByCollapse(r));

  const groups = rows.filter((r) => r.node.kind === "group");
  const allOpen = collapsed.size === 0;

  /** The row after which the new row (or its editor) appears, following Induk and Posisi. */
  const anchorOf = (d: AddDraft) => {
    const siblings = childrenOf(tree, d.parentId);
    if (d.index === 0) return d.parentId ?? TOP;
    const before = siblings[d.index - 1];
    const at = rows.findIndex((r) => r.node.id === before?.id);
    if (at < 0) return d.parentId ?? TOP;
    let end = at;
    while (end + 1 < rows.length && rows[end + 1].depth > rows[at].depth) end++;
    return rows[end].node.id;
  };

  const startBelow = (rowId: string | null, kind: AddDraft["kind"] = "item") => {
    if (readOnly) return;
    const slot = rowId ? slotAfter(rows, tree, rowId) : { parentId: null, index: tree.length };
    setDraft({
      kind: slot.parentId === null ? "group" : kind,
      parentId: slot.parentId,
      index: slot.index,
      description: "",
      quantity: "",
      unit: "Ls",
    });
    if (slot.parentId) setCollapsed((c) => new Set([...c].filter((id) => id !== slot.parentId)));
  };

  const commit = () => {
    if (!draft || !draft.description.trim()) return;
    const node: OeNode = {
      id: newId(),
      kind: draft.kind,
      description: draft.description.trim(),
      quantity: draft.kind === "item" ? Number(draft.quantity.replace(",", ".")) || 1 : undefined,
      unit: draft.kind === "item" ? draft.unit : undefined,
      children: [],
    };
    setTree(insertNode(tree, draft.parentId, draft.index, node));
    setDraft(null);
  };

  const anchor = draft ? anchorOf(draft) : null;
  const number = draft ? previewNumber(rows, tree, draft.parentId, draft.index) : "";
  const parentRow = draft?.parentId ? rows.find((r) => r.node.id === draft.parentId) : undefined;

  const editor = (key: string) => {
    if (!draft) return null;
    const props = { draft, setDraft, rows, tree, number, commit, cancel: () => setDraft(null) };
    if (mode === "A") return <InlinePanel key={key} {...props} parentRow={parentRow} />;
    if (mode === "B") return <InlineRow key={key} {...props} />;
    // C and D show where the row will land; the form lives in a drawer or a dialog.
    return <GhostRow key={key} number={number} draft={draft} />;
  };

  const addLine = (row: PricedNode) => {
    if (readOnly || draft) return null;
    if (mode === "A")
      return (
        <div className="oe-addline">
          <button type="button" className="oe-addpill" onClick={() => startBelow(row.node.id)}>
            <Plus size={14} aria-hidden="true" /> Tambah pekerjaan
          </button>
        </div>
      );
    if (mode === "B")
      return (
        <div className="oe-addline">
          <button
            type="button"
            className="oe-addpill"
            onClick={() => startBelow(row.node.id, "item")}
          >
            <Plus size={14} aria-hidden="true" /> Item pekerjaan
          </button>
          <button
            type="button"
            className="oe-addpill"
            onClick={() => startBelow(row.node.id, "group")}
          >
            <Plus size={14} aria-hidden="true" /> Subkelompok
          </button>
        </div>
      );
    if (mode === "D")
      return (
        <div className="oe-addline" data-mode="gap">
          <button
            type="button"
            className="oe-addplus"
            aria-label={`Tambah pekerjaan setelah ${row.number}`}
            onClick={() => startBelow(row.node.id)}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
          </button>
        </div>
      );
    return null;
  };

  return (
    <div className="oe-ws" data-mode={mode}>
      <header className="oe-ws-topbar">
        <button type="button" className="oe-ws-back" aria-label="Kembali" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <h1>OE Workspace</h1>
      </header>
      <div className="oe-ws-body">
        <div className="oe-ws-procurement">
          <label htmlFor="oe-ws-pick">Pengadaan</label>
          <select id="oe-ws-pick" value={procurement.id} onChange={(e) => onSwitch(e.target.value)}>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.number}
              </option>
            ))}
          </select>
          <span className={`badge ${oeStatusTone[procurement.status]}`}>
            {oeStatusLabel[procurement.status]}
          </span>
          <FunctionChip name={procurement.functionName} />
        </div>
        <h2 className="oe-ws-heading">Rincian estimasi</h2>
        <div className="oe-ws-toolbar">
          <div className="search">
            <MagnifyingGlass aria-hidden="true" />
            <input
              placeholder="Cari nomor atau uraian"
              aria-label="Cari nomor atau uraian"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="oe-ws-total">
            <span>{readOnly ? "Total OE" : "Total OE sementara"}</span>
            <strong>{rupiah(totals.total)}</strong>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() =>
              setCollapsed(allOpen ? new Set(groups.map((g) => g.node.id)) : new Set())
            }
          >
            {allOpen ? <ArrowsInLineVertical size={16} /> : <ArrowsOutLineVertical size={16} />}
            {allOpen ? "Tutup semua" : "Buka semua"}
          </button>
        </div>
        <div className="oe-grid-wrap">
          <div className="oe-grid" role="table" aria-label="Rincian estimasi">
            <div className="oe-head" role="row">
              <div className="oe-h oe-h-desc">Uraian pekerjaan</div>
              <div className="oe-h oe-h-num">Kuantitas</div>
              <div className="oe-h oe-h-unit">Satuan</div>
              <div className="oe-h oe-h-cost">Estimasi biaya</div>
              <div className="oe-h oe-h-sub">Material</div>
              <div className="oe-h oe-h-sub">Jasa</div>
              <div className="oe-h oe-h-sub">Total</div>
            </div>
            {anchor === TOP && editor("top")}
            {visible.map((row) => (
              <Fragment key={row.node.id}>
                <Row
                  row={row}
                  collapsed={collapsed.has(row.node.id)}
                  open={open.has(row.node.id)}
                  mode={mode}
                  readOnly={readOnly || Boolean(draft)}
                  onToggle={() => {
                    const set = row.node.kind === "group" ? collapsed : open;
                    const next = new Set(set);
                    if (next.has(row.node.id)) next.delete(row.node.id);
                    else next.add(row.node.id);
                    if (row.node.kind === "group") setCollapsed(next);
                    else setOpen(next);
                  }}
                  onGutterAdd={() => startBelow(row.node.id)}
                >
                  {!open.has(row.node.id) && addLine(row)}
                </Row>
                {row.node.kind === "item" && open.has(row.node.id) && (
                  <ItemDetail
                    row={row}
                    readOnly={readOnly}
                    onPrice={(typed) => setTree(updateNode(tree, row.node.id, { typed }))}
                  />
                )}
                {anchor === row.node.id && editor(row.node.id)}
              </Fragment>
            ))}
            {!rows.length && !draft && (
              <div className="oe-empty">
                <button type="button" className="btn" onClick={() => startBelow(null)}>
                  <Plus size={16} /> Tambah pekerjaan
                </button>
              </div>
            )}
          </div>
          {rows.length > 0 && !readOnly && !draft && (
            <button type="button" className="oe-addend" onClick={() => startBelow(null)}>
              <Plus size={14} aria-hidden="true" /> Tambah kelompok
            </button>
          )}
        </div>
      </div>
      <footer className="oe-ws-footer">
        <span className="oe-ws-count">
          {totals.priced} dari {totals.items} item dihitung
        </span>
        <span className="oe-ws-sum">
          {readOnly ? "Total OE" : "Total OE sementara"} <strong>{rupiah(totals.total)}</strong>
        </span>
        {!readOnly && procurement.status === "draft" && (
          <button
            type="button"
            className="btn quiet oe-danger"
            onClick={() => setConfirm("discard")}
          >
            <Trash size={16} /> Hapus draf
          </button>
        )}
        {!readOnly && (
          <button type="button" className="btn" onClick={() => toast("Draft tersimpan.")}>
            <FloppyDisk size={16} /> Simpan draf
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => toast("Ekspor Excel tidak dibuat di prototipe.")}
        >
          <DownloadSimple size={16} /> Ekspor Excel
        </button>
        {!readOnly && (
          <button
            type="button"
            className="btn primary"
            disabled={!totals.items || totals.priced < totals.items}
            onClick={() => setConfirm("finish")}
          >
            <Check size={16} /> Selesaikan OE
          </button>
        )}
      </footer>

      {mode === "C" && draft && (
        <aside className="oe-drawer" aria-label="Tambah pekerjaan">
          <div className="oe-drawer-head">
            <h2>Tambah pekerjaan</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Tutup"
              onClick={() => setDraft(null)}
            >
              <X size={18} />
            </button>
          </div>
          <AddFields
            draft={draft}
            setDraft={setDraft}
            rows={rows}
            tree={tree}
            number={number}
            stacked
          />
          <div className="oe-drawer-actions">
            <button type="button" className="btn" onClick={() => setDraft(null)}>
              Batal
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!draft.description.trim()}
              onClick={commit}
            >
              Tambahkan pekerjaan
            </button>
          </div>
        </aside>
      )}

      {mode === "D" && (
        <Modal
          open={Boolean(draft)}
          onOpenChange={(v) => !v && setDraft(null)}
          title="Tambah pekerjaan"
          className="oe-add-modal"
        >
          {draft && (
            <>
              <div className="oe-modal-grid">
                <AddFields
                  draft={draft}
                  setDraft={setDraft}
                  rows={rows}
                  tree={tree}
                  number={number}
                  stacked
                />
                <TreePreview rows={rows} tree={tree} draft={draft} number={number} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setDraft(null)}>
                  Batal
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={!draft.description.trim()}
                  onClick={commit}
                >
                  Tambahkan pekerjaan
                </button>
              </div>
            </>
          )}
        </Modal>
      )}

      <Modal
        open={confirm === "finish"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Selesaikan OE?"
      >
        <p>OE yang selesai menjadi OE Pengadaan dan tidak dapat diubah lagi.</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setConfirm(null)}>
            Batal
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              onChange(tree, "done");
              setConfirm(null);
              setDraft(null);
            }}
          >
            Selesaikan OE
          </button>
        </div>
      </Modal>
      <Modal
        open={confirm === "discard"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Hapus draf OE?"
      >
        <p>Semua pekerjaan di draf ini dihapus.</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setConfirm(null)}>
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              setConfirm(null);
              onDiscard();
            }}
          >
            Hapus draf
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Row({
  row,
  collapsed,
  open,
  mode,
  readOnly,
  onToggle,
  onGutterAdd,
  children,
}: {
  row: PricedNode;
  collapsed: boolean;
  open: boolean;
  mode: AddMode;
  readOnly: boolean;
  onToggle: () => void;
  onGutterAdd: () => void;
  children: ReactNode;
}) {
  const isGroup = row.node.kind === "group";
  const expanded = isGroup ? !collapsed : open;
  return (
    <div
      className="oe-row"
      role="row"
      data-kind={row.node.kind}
      data-depth={Math.min(row.depth, 2)}
    >
      <div className="oe-c oe-c-desc" style={{ paddingLeft: 12 + row.depth * 20 }}>
        {mode === "C" && !readOnly && (
          <button
            type="button"
            className="oe-gutter"
            aria-label={`Tambah pekerjaan setelah ${row.number}`}
            onClick={onGutterAdd}
          >
            <Plus size={14} weight="bold" />
          </button>
        )}
        <button
          type="button"
          className="oe-caret"
          aria-expanded={expanded}
          aria-label={expanded ? "Tutup" : "Buka"}
          onClick={onToggle}
        >
          {expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
        </button>
        <span className="oe-num">{row.number}</span>
        <span className="oe-text">{row.node.description}</span>
      </div>
      <div className="oe-c oe-c-num">{row.node.quantity ?? ""}</div>
      <div className="oe-c oe-c-unit">{row.node.unit ?? ""}</div>
      <div className="oe-c oe-c-num">{isGroup || row.price ? rupiah(row.material) : "–"}</div>
      <div className="oe-c oe-c-num">{isGroup || row.price ? rupiah(row.service) : "–"}</div>
      <div className="oe-c oe-c-num oe-c-total">
        {isGroup || row.price ? (
          <>
            {row.typed && (
              <span className="oe-typed" title="Harga diketik Evaluator">
                <PencilSimple size={12} weight="bold" aria-hidden="true" />
                <span className="sr-only">Diketik</span>
              </span>
            )}
            {rupiah(row.total)}
          </>
        ) : (
          <span className="badge">Belum dihitung</span>
        )}
      </div>
      {children}
    </div>
  );
}

const digits = (text: string) => Number(text.replace(/\D/g, "")) || 0;

function ItemDetail({
  row,
  readOnly,
  onPrice,
}: {
  row: PricedNode;
  readOnly: boolean;
  onPrice: (typed: OeNode["typed"]) => void;
}) {
  const unit = row.node.unit ?? "";
  const price = row.price;
  const set = (key: "material" | "service", value: string) =>
    onPrice({ material: price?.material ?? 0, service: price?.service ?? 0, [key]: digits(value) });
  return (
    <div className="oe-detail" role="row">
      <div className="oe-detail-prices">
        <h3>Harga satuan</h3>
        <label className="field">
          Material / {unit}
          <input
            inputMode="numeric"
            disabled={readOnly}
            value={price ? price.material.toLocaleString("id-ID") : ""}
            placeholder="0"
            onChange={(e) => set("material", e.target.value)}
          />
        </label>
        <label className="field">
          Jasa / {unit}
          <input
            inputMode="numeric"
            disabled={readOnly}
            value={price ? price.service.toLocaleString("id-ID") : ""}
            placeholder="0"
            onChange={(e) => set("service", e.target.value)}
          />
        </label>
        <div className="oe-detail-total">
          <span>Total / {unit}</span>
          <strong>{price ? rupiah(price.material + price.service) : "–"}</strong>
        </div>
        {row.typed && (
          <div className="oe-detail-typed">
            <span className="badge info">
              <PencilSimple size={12} weight="bold" aria-hidden="true" /> Diketik
            </span>
            {row.refs.length > 0 && !readOnly && (
              <button type="button" className="btn quiet small" onClick={() => onPrice(undefined)}>
                Pakai acuan
              </button>
            )}
          </div>
        )}
      </div>
      <div className="oe-detail-refs">
        <h3>Acuan harga</h3>
        {row.refs.length ? (
          <table className="table oe-ref-table">
            <thead>
              <tr>
                <th>Sumber OE</th>
                <th>Tahun</th>
                <th>Fungsi</th>
                <th className="numeric">Material / {unit}</th>
                <th className="numeric">Jasa / {unit}</th>
                <th className="numeric">Total / {unit}</th>
              </tr>
            </thead>
            <tbody>
              {row.refs.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.source}
                    <small className="muted">{r.description}</small>
                  </td>
                  <td>{r.year}</td>
                  <td>
                    <FunctionChip name={r.functionName} />
                  </td>
                  <td className="numeric">{rupiah(r.material)}</td>
                  <td className="numeric">{rupiah(r.service)}</td>
                  <td className="numeric">
                    <strong>{rupiah((r.material ?? 0) + (r.service ?? 0))}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">Tidak ada acuan harga</p>
        )}
      </div>
    </div>
  );
}

/* ---------------- Add editors ---------------- */

interface EditorProps {
  draft: AddDraft;
  setDraft: (d: AddDraft) => void;
  rows: PricedNode[];
  tree: OeNode[];
  number: string;
}

function parentChoices(rows: PricedNode[]) {
  return rows.filter((r) => r.node.kind === "group");
}

function positionChoices(rows: PricedNode[], tree: OeNode[], parentId: string | null) {
  const siblings = childrenOf(tree, parentId);
  return [
    { index: 0, label: "Di awal" },
    ...siblings.map((s, i) => {
      const r = rows.find((x) => x.node.id === s.id);
      return { index: i + 1, label: `Setelah ${r?.number ?? ""} · ${s.description}` };
    }),
  ];
}

function ParentSelect({
  draft,
  setDraft,
  rows,
  tree,
  id,
}: Omit<EditorProps, "number"> & { id: string }) {
  return (
    <select
      id={id}
      value={draft.parentId ?? TOP}
      onChange={(e) => {
        const parentId = e.target.value === TOP ? null : e.target.value;
        setDraft({
          ...draft,
          parentId,
          index: childrenOf(tree, parentId).length,
          kind: parentId === null ? "group" : draft.kind,
        });
      }}
    >
      <option value={TOP}>Paling atas</option>
      {parentChoices(rows).map((r) => (
        <option key={r.node.id} value={r.node.id}>
          {r.number} · {r.node.description}
        </option>
      ))}
    </select>
  );
}

function PositionSelect({
  draft,
  setDraft,
  rows,
  tree,
  id,
}: Omit<EditorProps, "number"> & { id: string }) {
  return (
    <select
      id={id}
      value={draft.index}
      onChange={(e) => setDraft({ ...draft, index: Number(e.target.value) })}
    >
      {positionChoices(rows, tree, draft.parentId).map((p) => (
        <option key={p.index} value={p.index}>
          {p.label}
        </option>
      ))}
    </select>
  );
}

function KindToggle({ draft, setDraft }: Pick<EditorProps, "draft" | "setDraft">) {
  return (
    <div className="oe-kind" role="radiogroup" aria-label="Jenis">
      {(
        [
          ["item", "Item pekerjaan", FileText],
          ["group", "Subkelompok", Folder],
        ] as const
      ).map(([kind, label, Icon]) => (
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={draft.kind === kind}
          disabled={kind === "item" && draft.parentId === null}
          onClick={() => setDraft({ ...draft, kind })}
        >
          <Icon size={16} aria-hidden="true" /> {label}
        </button>
      ))}
    </div>
  );
}

function AddFields({
  draft,
  setDraft,
  rows,
  tree,
  number,
  stacked,
}: EditorProps & { stacked?: boolean }) {
  return (
    <div className={`oe-fields ${stacked ? "stacked" : ""}`}>
      <div className="field oe-f-kind">
        <span className="field-label">Jenis</span>
        <KindToggle draft={draft} setDraft={setDraft} />
      </div>
      <div className="field oe-f-parent">
        <label htmlFor="oe-parent">Induk</label>
        <ParentSelect draft={draft} setDraft={setDraft} rows={rows} tree={tree} id="oe-parent" />
      </div>
      <div className="field oe-f-pos">
        <label htmlFor="oe-pos">Posisi</label>
        <PositionSelect draft={draft} setDraft={setDraft} rows={rows} tree={tree} id="oe-pos" />
      </div>
      <div className="field oe-f-no">
        <span className="field-label">Nomor</span>
        <span className="oe-no">{number}</span>
      </div>
      <div className="field oe-f-desc">
        <label htmlFor="oe-desc">
          {draft.kind === "item" ? "Uraian pekerjaan" : "Nama subkelompok"}
        </label>
        <input
          id="oe-desc"
          autoFocus
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </div>
      {draft.kind === "item" && (
        <>
          <div className="field oe-f-qty">
            <label htmlFor="oe-qty">Kuantitas</label>
            <input
              id="oe-qty"
              inputMode="decimal"
              value={draft.quantity}
              onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
            />
          </div>
          <div className="field oe-f-unit">
            <label htmlFor="oe-unit">Satuan</label>
            <select
              id="oe-unit"
              value={draft.unit}
              onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
            >
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}

/** A: the panel from the reference picture, opened right under the row. */
function InlinePanel({
  parentRow,
  commit,
  cancel,
  ...props
}: EditorProps & { parentRow?: PricedNode; commit: () => void; cancel: () => void }) {
  return (
    <div className="oe-panel">
      <div className="oe-panel-head">
        <h3>{parentRow ? `Tambah pekerjaan di ${parentRow.number}` : "Tambah kelompok"}</h3>
        <button type="button" className="icon-button" aria-label="Tutup" onClick={cancel}>
          <X size={18} />
        </button>
      </div>
      <AddFields {...props} />
      <div className="oe-panel-foot">
        <span className="muted">
          <Info size={16} aria-hidden="true" /> Nomor {props.number} mengikuti induk
        </span>
        <button type="button" className="btn" onClick={cancel}>
          Batal
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!props.draft.description.trim()}
          onClick={commit}
        >
          Tambahkan pekerjaan
        </button>
      </div>
    </div>
  );
}

/** B: a new row typed straight into the table, like a spreadsheet. */
function InlineRow({
  draft,
  setDraft,
  rows,
  tree,
  number,
  commit,
  cancel,
}: EditorProps & { commit: () => void; cancel: () => void }) {
  const depth = draft.parentId
    ? (rows.find((r) => r.node.id === draft.parentId)?.depth ?? -1) + 1
    : 0;
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") cancel();
  };
  return (
    <div className="oe-inline">
      <div className="oe-row oe-row-new" data-kind={draft.kind}>
        <div className="oe-c oe-c-desc" style={{ paddingLeft: 12 + depth * 20 }}>
          <span className="oe-caret-space">
            {draft.kind === "group" ? <Folder size={14} /> : <FileText size={14} />}
          </span>
          <span className="oe-num">{number}</span>
          <input
            autoFocus
            aria-label={draft.kind === "item" ? "Uraian pekerjaan" : "Nama subkelompok"}
            placeholder={draft.kind === "item" ? "Uraian pekerjaan" : "Nama subkelompok"}
            value={draft.description}
            onKeyDown={keys}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>
        <div className="oe-c oe-c-num">
          {draft.kind === "item" && (
            <input
              aria-label="Kuantitas"
              inputMode="decimal"
              placeholder="0"
              value={draft.quantity}
              onKeyDown={keys}
              onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
            />
          )}
        </div>
        <div className="oe-c oe-c-unit">
          {draft.kind === "item" && (
            <select
              aria-label="Satuan"
              value={draft.unit}
              onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
            >
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          )}
        </div>
        <div className="oe-c oe-c-later">Dihitung setelah ditambahkan</div>
      </div>
      <div className="oe-inline-bar">
        <KindToggle draft={draft} setDraft={setDraft} />
        <label>
          Induk
          <ParentSelect
            draft={draft}
            setDraft={setDraft}
            rows={rows}
            tree={tree}
            id="oe-inline-parent"
          />
        </label>
        <label>
          Posisi
          <PositionSelect
            draft={draft}
            setDraft={setDraft}
            rows={rows}
            tree={tree}
            id="oe-inline-pos"
          />
        </label>
        <span className="oe-inline-actions">
          <button type="button" className="btn small" onClick={cancel}>
            Batal
          </button>
          <button
            type="button"
            className="btn primary small"
            disabled={!draft.description.trim()}
            onClick={commit}
          >
            Tambahkan
          </button>
        </span>
      </div>
    </div>
  );
}

/** C and D: an empty row shows where the new work will land while the form is elsewhere. */
function GhostRow({ number, draft }: { number: string; draft: AddDraft }) {
  return (
    <div className="oe-row oe-ghost" data-kind={draft.kind}>
      <div className="oe-c oe-c-desc">
        <span className="oe-caret-space">
          <Plus size={14} />
        </span>
        <span className="oe-num">{number}</span>
        <span className="oe-text">
          {draft.description ||
            (draft.kind === "item" ? "Item pekerjaan baru" : "Subkelompok baru")}
        </span>
      </div>
      <div className="oe-c oe-c-num">{draft.kind === "item" ? draft.quantity : ""}</div>
      <div className="oe-c oe-c-unit">{draft.kind === "item" ? draft.unit : ""}</div>
      <div className="oe-c oe-c-later">Dihitung setelah ditambahkan</div>
    </div>
  );
}

/** D: the dialog shows the Induk with its rows and where the new one goes. */
function TreePreview({
  rows,
  tree,
  draft,
  number,
}: {
  rows: PricedNode[];
  tree: OeNode[];
  draft: AddDraft;
  number: string;
}) {
  const parent = draft.parentId ? rows.find((r) => r.node.id === draft.parentId) : undefined;
  const siblings = childrenOf(tree, draft.parentId);
  const list = siblings.map((s) => ({ id: s.id, text: s.description, isNew: false }));
  list.splice(draft.index, 0, {
    id: "new",
    text: draft.description || (draft.kind === "item" ? "Item pekerjaan baru" : "Subkelompok baru"),
    isNew: true,
  });
  // Rows after the new one move down a number.
  void number;
  return (
    <div className="oe-tree-preview" aria-label="Letak pekerjaan baru">
      <strong>{parent ? `${parent.number} ${parent.node.description}` : "Paling atas"}</strong>
      <ul>
        {list.map((l, i) => (
          <li key={l.id + i} data-new={l.isNew}>
            <span className="oe-num">{previewNumber(rows, tree, draft.parentId, i)}</span> {l.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
