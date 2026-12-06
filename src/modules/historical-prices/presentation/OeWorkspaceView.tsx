import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowsInLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsInLineVertical";
import { ArrowsOutLineVertical } from "@phosphor-icons/react/dist/csr/ArrowsOutLineVertical";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { FloppyDisk } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Fragment, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";
import { money, roundedMoney as rupiah } from "../../../shared/formatting/display";
import { errorMessage } from "../../../shared/kernel/error-message";
import { Badge } from "../../../shared/ui/badge";
import { FunctionChip } from "../../../shared/ui/function-accent";
import { Modal } from "../../../shared/ui/modal";
import { SelectField } from "../../../shared/ui/select-field";
import { SkipToContent } from "../../../shared/ui/skip-to-content";
import { referencePrice } from "../domain/estimate-aid";
import type { HistoricalItem } from "../domain/models";
import { typedAmount, type PricedRow, type UnitPrice } from "../domain/oe-workspace-prices";
import { oeStatusLabel, oeStatusTone } from "./oe-workspace-overview";
import { ReferenceHead, ReferenceRow } from "./ReferenceRow";
import { bankRoutes } from "./routes";
import type { NewEntry, OeWorkspaceModel, WorkEntry } from "./useOeWorkspace";

const TOP = "__top__";
/** A quantity as Indonesians write it: 2.5 becomes 2,5. */
const amount = (value: string | undefined) => (value ?? "").replace(".", ",");

export function OeWorkspaceView(model: OeWorkspaceModel) {
  const { procurement, status, readOnly, visible, rows, adding, confirm } = model;
  const unitsId = useId();
  if (!procurement) return null;
  /** The row after which the new row is typed, following its Induk and Posisi. */
  const anchor = (() => {
    if (!adding) return null;
    const { parentId, index } = adding.slot;
    if (index === 0) return parentId ?? TOP;
    const siblings =
      parentId === null
        ? model.tree
        : (rows.find((r) => r.node.id === parentId)?.node.children ?? []);
    const before = rows.findIndex((r) => r.node.id === siblings[index - 1]?.id);
    if (before < 0) return parentId ?? TOP;
    let end = before;
    while (end + 1 < rows.length && rows[end + 1].depth > rows[before].depth) end++;
    // Rows of a closed Kelompok are hidden: the new row follows the last row still shown.
    const shown = new Set(visible.map((r) => r.node.id));
    while (end > before && !shown.has(rows[end].node.id)) end--;
    return rows[end].node.id;
  })();
  const newRow = adding && <NewRow {...model} unitsId={unitsId} />;
  const totalLabel = readOnly ? "Total OE" : "Total OE sementara";
  return (
    <div className="oew-ws">
      <SkipToContent />
      <header className="oew-ws-topbar">
        <Link className="oew-ws-back" to={bankRoutes.home} aria-label="Kembali ke Bank Data OE">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <h1>OE Workspace</h1>
      </header>
      <main className="oew-ws-body" id="main-content" tabIndex={-1}>
        <div className="oew-ws-procurement">
          <div className="oew-ws-pick">
            <label htmlFor="oew-ws-pick">Pengadaan</label>
            <SelectField
              id="oew-ws-pick"
              ariaLabel="Pengadaan"
              items={model.choices.map(({ procurement: p }) => ({
                value: p.id,
                label: `${p.name} · ${p.number}`,
              }))}
              value={procurement.id}
              onValueChange={model.switchTo}
            />
          </div>
          <Badge tone={oeStatusTone[status]}>{oeStatusLabel[status]}</Badge>
          <FunctionChip name={procurement.functionName} />
        </div>
        <section className="panel oew-ws-panel" aria-labelledby="oew-ws-title">
          <div className="oew-ws-toolbar">
            <h2 id="oew-ws-title">Rincian estimasi</h2>
            <span className="search oew-ws-search">
              <MagnifyingGlass aria-hidden="true" />
              <input
                aria-label="Cari nomor atau uraian"
                placeholder="Cari nomor atau uraian"
                value={model.query}
                onChange={(e) => model.setQuery(e.target.value)}
              />
            </span>
            <span className="oew-ws-total">
              {totalLabel} <strong>{rupiah(model.total)}</strong>
            </span>
            <button type="button" className="btn" onClick={model.toggleAll} disabled={!rows.length}>
              {model.allOpen ? (
                <ArrowsInLineVertical size={16} aria-hidden="true" />
              ) : (
                <ArrowsOutLineVertical size={16} aria-hidden="true" />
              )}
              {model.allOpen ? "Tutup semua" : "Buka semua"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void model.exportExcel()}
              disabled={!rows.length || model.exporting}
            >
              <DownloadSimple size={16} aria-hidden="true" />
              {model.exporting ? "Membuat berkas…" : "Ekspor Excel"}
            </button>
          </div>
          <div className="oew-grid-wrap">
            <div className="oew-grid" role="table" aria-label="Rincian estimasi">
              <div role="rowgroup">
                <div className="oew-head" role="row">
                  <div className="oew-h oew-h-desc" role="columnheader">
                    Uraian pekerjaan
                  </div>
                  <div className="oew-h oew-h-qty" role="columnheader">
                    Kuantitas
                  </div>
                  <div className="oew-h oew-h-unit" role="columnheader">
                    Satuan
                  </div>
                  <div className="oew-h oew-h-cost" aria-hidden="true">
                    Estimasi biaya
                  </div>
                  <div className="oew-h oew-h-sub" role="columnheader">
                    Material
                  </div>
                  <div className="oew-h oew-h-sub" role="columnheader">
                    Jasa
                  </div>
                  <div className="oew-h oew-h-sub" role="columnheader">
                    Total
                  </div>
                </div>
              </div>
              <div role="rowgroup">
                {anchor === TOP && newRow}
                {visible.map((row) => (
                  <Fragment key={row.node.id}>
                    {model.editing?.id === row.node.id ? (
                      <EditRow {...model} row={row} unitsId={unitsId} />
                    ) : (
                      <WorkRow {...model} row={row} />
                    )}
                    {row.node.kind === "item" &&
                      model.opened.has(row.node.id) &&
                      model.editing?.id !== row.node.id && <ItemDetail {...model} row={row} />}
                    {anchor === row.node.id && newRow}
                  </Fragment>
                ))}
              </div>
            </div>
            {!readOnly && !adding && (
              <button
                type="button"
                className="oew-add-group"
                onClick={() => model.startAdding(null, "group")}
              >
                <Plus size={14} aria-hidden="true" /> Tambah kelompok
              </button>
            )}
            <datalist id={unitsId}>
              {model.units.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>
          </div>
        </section>
      </main>
      <footer className="oew-ws-footer">
        <span className="oew-ws-count">
          {model.pricedCount} dari {model.itemCount} item dihitung
        </span>
        <span className="oew-ws-total">
          {totalLabel} <strong>{rupiah(model.total)}</strong>
        </span>
        {!readOnly && model.hasDraft && (
          <button
            type="button"
            className="btn quiet oew-danger"
            onClick={() => model.setConfirm({ kind: "discard" })}
          >
            <Trash size={16} aria-hidden="true" /> Hapus draft
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            className="btn"
            disabled={!model.dirty || model.busy}
            onClick={() => void model.saveDraft()}
          >
            <FloppyDisk size={16} aria-hidden="true" /> Simpan draft
          </button>
        )}
        {status !== "done" && (
          <button
            type="button"
            className="btn primary"
            disabled={!model.canFinish}
            onClick={() => model.setConfirm({ kind: "finish" })}
          >
            <Check size={16} aria-hidden="true" /> Selesaikan OE
          </button>
        )}
      </footer>
      <Modal
        open={confirm?.kind === "finish"}
        onOpenChange={(open) => !open && !model.finishing && model.setConfirm(undefined)}
        title="Selesaikan OE?"
        description="OE yang selesai menjadi OE Pengadaan dan tidak dapat diubah lagi."
      >
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            disabled={model.finishing}
            onClick={() => model.setConfirm(undefined)}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={model.finishing}
            onClick={() => void model.finish()}
          >
            {model.finishing ? "Menyelesaikan…" : "Selesaikan OE"}
          </button>
        </div>
      </Modal>
      <Modal
        open={confirm?.kind === "group"}
        onOpenChange={(open) => !open && model.setConfirm(undefined)}
        title="Hapus kelompok?"
        description="Semua pekerjaan di dalamnya ikut dihapus."
      >
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => model.setConfirm(undefined)}>
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => confirm?.kind === "group" && model.remove(confirm.id)}
          >
            Hapus kelompok
          </button>
        </div>
      </Modal>
      <Modal
        open={confirm?.kind === "discard"}
        onOpenChange={(open) => !open && model.setConfirm(undefined)}
        title="Hapus draft OE?"
        description="Semua pekerjaan di draft ini dihapus."
      >
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => model.setConfirm(undefined)}>
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={model.busy}
            onClick={() => void model.discard()}
          >
            Hapus draft
          </button>
        </div>
      </Modal>
      <Modal
        open={model.blocker.state === "blocked"}
        onOpenChange={(open) => !open && model.blocker.state === "blocked" && model.blocker.reset()}
        title="Perubahan belum disimpan"
      >
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            onClick={() => model.blocker.state === "blocked" && model.blocker.reset()}
          >
            Tetap di sini
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => model.blocker.state === "blocked" && model.blocker.proceed()}
          >
            Keluar tanpa menyimpan
          </button>
        </div>
      </Modal>
    </div>
  );
}

const indent = (depth: number) => ({ paddingLeft: `calc(12px + ${depth} * 20px)` });

const sum = (value: string | undefined) => (value === undefined ? "–" : rupiah(value));

function WorkRow({ row, ...model }: OeWorkspaceModel & { row: PricedRow }) {
  const { node } = row;
  const isGroup = node.kind === "group";
  const open = isGroup ? !model.collapsed.has(node.id) : model.opened.has(node.id);
  const quiet = model.readOnly || Boolean(model.adding) || Boolean(model.editing);
  return (
    <div className="oew-row" role="row" data-kind={node.kind} data-depth={Math.min(row.depth, 2)}>
      <div className="oew-c oew-c-desc" role="cell" style={indent(row.depth)}>
        {isGroup ? (
          <button
            type="button"
            className="oew-caret"
            aria-expanded={open}
            aria-label={`${open ? "Tutup" : "Buka"} ${row.number}`}
            onClick={() => model.toggle(node.id)}
          >
            {open ? <CaretDown size={14} /> : <CaretRight size={14} />}
          </button>
        ) : (
          <button
            type="button"
            className="oew-caret"
            aria-expanded={open}
            aria-label={`${open ? "Tutup" : "Buka"} harga ${row.number}`}
            onClick={() => model.toggleItem(node.id)}
          >
            {open ? <CaretDown size={14} /> : <CaretRight size={14} />}
          </button>
        )}
        <span className="oew-num">{row.number}</span>
        <span className="oew-text">{node.description}</span>
        {!quiet && (
          <span className="oew-row-actions">
            <button
              type="button"
              className="icon-button"
              aria-label={`Ubah ${row.number}`}
              onClick={() => model.startEditing(node.id)}
            >
              <PencilSimple size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Hapus ${row.number}`}
              onClick={() => model.remove(node.id)}
            >
              <Trash size={16} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      <div className="oew-c oew-c-num" role="cell">
        {amount(node.quantity)}
      </div>
      <div className="oew-c oew-c-unit" role="cell">
        {node.unit}
      </div>
      <div className="oew-c oew-c-num" role="cell">
        {sum(row.amount?.material)}
      </div>
      <div className="oew-c oew-c-num" role="cell">
        {sum(row.amount?.service)}
      </div>
      <div className="oew-c oew-c-num oew-c-total" role="cell">
        {row.typed && (
          <span className="oew-typed" title="Diketik">
            <PencilSimple size={12} weight="bold" aria-hidden="true" />
            <span className="sr-only">Diketik</span>
          </span>
        )}
        {row.amount || isGroup ? (
          sum(row.amount?.total)
        ) : row.aid ? (
          <Badge>Belum dihitung</Badge>
        ) : (
          <span className="oew-pending">Menghitung…</span>
        )}
      </div>
      {/* An opened Item shows its harga below; the line comes back once it is closed. */}
      {!quiet && !(open && !isGroup) && (
        <div className="oew-addline">
          <button
            type="button"
            className="oew-addpill"
            aria-label={`Item pekerjaan ${isGroup ? "di awal" : "setelah"} ${row.number}`}
            onClick={() => model.startAdding(node.id, "item")}
          >
            <Plus size={14} aria-hidden="true" /> Item pekerjaan
          </button>
          <button
            type="button"
            className="oew-addpill"
            aria-label={`Subkelompok ${isGroup ? "di awal" : "setelah"} ${row.number}`}
            onClick={() => model.startAdding(node.id, "group")}
          >
            <Plus size={14} aria-hidden="true" /> Subkelompok
          </button>
        </div>
      )}
    </div>
  );
}

/** The three cells typed straight into the table, for a new row and for a change. */
function EntryCells({
  entry,
  change,
  commit,
  cancel,
  number,
  depth,
  unitsId,
}: {
  entry: WorkEntry;
  change: (patch: Partial<WorkEntry>) => void;
  commit: () => void;
  cancel: () => void;
  number: string;
  depth: number;
  unitsId: string;
}) {
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  };
  const item = entry.kind === "item";
  return (
    <>
      <div className="oew-c oew-c-desc" role="cell" style={indent(depth)}>
        <span className="oew-caret-space" aria-hidden="true">
          {item ? <FileText size={14} /> : <Folder size={14} />}
        </span>
        <span className="oew-num">{number}</span>
        <input
          autoFocus
          aria-label={item ? "Uraian pekerjaan" : "Nama kelompok"}
          placeholder={item ? "Uraian pekerjaan" : "Nama kelompok"}
          aria-invalid={Boolean(entry.error) || undefined}
          value={entry.description}
          onKeyDown={keys}
          onChange={(e) => change({ description: e.target.value, error: "" })}
        />
      </div>
      <div className="oew-c oew-c-num" role="cell">
        {item && (
          <input
            aria-label="Kuantitas"
            inputMode="decimal"
            placeholder="0"
            value={entry.quantity}
            onKeyDown={keys}
            onChange={(e) => change({ quantity: e.target.value, error: "" })}
          />
        )}
      </div>
      <div className="oew-c oew-c-unit" role="cell">
        {item && (
          <input
            aria-label="Satuan"
            list={unitsId}
            placeholder="Satuan"
            value={entry.unit}
            onKeyDown={keys}
            onChange={(e) => change({ unit: e.target.value, error: "" })}
          />
        )}
      </div>
    </>
  );
}

function NewRow(model: OeWorkspaceModel & { unitsId: string }) {
  const entry = model.adding!;
  const parent = model.rows.find((r) => r.node.id === entry.slot.parentId);
  const cancel = () => model.setAdding(null);
  const change = (patch: Partial<NewEntry>) => model.setAdding({ ...entry, ...patch });
  return (
    <div className="oew-new" role="row" data-kind={entry.kind}>
      <div className="oew-row oew-row-entry">
        <EntryCells
          entry={entry}
          change={change}
          commit={() => void model.commitAdding()}
          cancel={cancel}
          number={model.addingNumber}
          depth={parent ? parent.depth + 1 : 0}
          unitsId={model.unitsId}
        />
      </div>
      <div className="oew-new-bar">
        <div className="oew-kind" role="radiogroup" aria-label="Jenis">
          {(
            [
              ["item", "Item pekerjaan"],
              ["group", entry.slot.parentId === null ? "Kelompok" : "Subkelompok"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={entry.kind === kind}
              disabled={kind === "item" && entry.slot.parentId === null}
              onClick={() => change({ kind, error: "" })}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="oew-new-select">
          <span>Induk</span>
          <SelectField
            ariaLabel="Induk"
            items={[
              { value: TOP, label: "Paling atas" },
              ...model.parents.map((r) => ({
                value: r.node.id,
                label: `${r.number} · ${r.node.description}`,
              })),
            ]}
            value={entry.slot.parentId ?? TOP}
            onValueChange={(value) => model.setAddingParent(value === TOP ? null : value)}
          />
        </label>
        <label className="oew-new-select">
          <span>Posisi</span>
          <SelectField
            ariaLabel="Posisi"
            items={model.positions.map((p) => ({ value: String(p.index), label: p.label }))}
            value={String(entry.slot.index)}
            onValueChange={(value) =>
              change({ slot: { ...entry.slot, index: Number(value) }, error: "" })
            }
          />
        </label>
        {entry.error && (
          <p className="oew-entry-error" role="alert">
            {entry.error}
          </p>
        )}
        <span className="oew-new-actions">
          <button type="button" className="btn small" onClick={cancel}>
            Batal
          </button>
          <button type="button" className="btn small" onClick={() => void model.commitAdding()}>
            Tambahkan
          </button>
        </span>
      </div>
    </div>
  );
}

function EditRow({ row, ...model }: OeWorkspaceModel & { row: PricedRow; unitsId: string }) {
  const entry = model.editing!;
  const cancel = () => model.setEditing(null);
  return (
    <div className="oew-new" role="row" data-kind={entry.kind}>
      <div className="oew-row oew-row-entry">
        <EntryCells
          entry={entry}
          change={(patch) => model.setEditing({ ...entry, ...patch })}
          commit={model.commitEditing}
          cancel={cancel}
          number={row.number}
          depth={row.depth}
          unitsId={model.unitsId}
        />
      </div>
      <div className="oew-new-bar">
        {entry.error && (
          <p className="oew-entry-error" role="alert">
            {entry.error}
          </p>
        )}
        <span className="oew-new-actions">
          <button type="button" className="btn small" onClick={cancel}>
            Batal
          </button>
          <button type="button" className="btn small" onClick={model.commitEditing}>
            Simpan
          </button>
        </span>
      </div>
    </div>
  );
}

/** A harga for its input: 600.000 or 1.250,5. */
const typedText = (value: string | undefined) => (value === undefined ? "" : money(value).slice(2));
const priceText = (price: UnitPrice | undefined) => ({
  material: typedText(price?.material),
  service: typedText(price?.service),
});

/** An opened Item: its harga satuan, typed or from Bantuan Estimasi, and its Acuan harga. */
function ItemDetail({ row, ...model }: OeWorkspaceModel & { row: PricedRow }) {
  const { node, aid } = row;
  const unit = node.unit ?? "";
  // What the Evaluator types stays as typed; until then the fields follow the price in use.
  const [own, setOwn] = useState<{ material: string; service: string } | null>(
    row.typed ? priceText(row.price) : null,
  );
  const [error, setError] = useState("");
  const shown = own ?? priceText(row.price);
  const change = (key: keyof UnitPrice, value: string) => {
    const next = { ...shown, [key]: value };
    setOwn(next);
    try {
      model.setPrice(node.id, {
        material: typedAmount(next.material),
        service: typedAmount(next.service),
      });
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const errorId = `oew-price-error-${node.id}`;
  /** The words find nothing, while Acuan Mirip wait to be used. */
  const similarOnly = Boolean(aid && !aid.references.length && aid.similarCandidates);
  const acuanHeading = useRef<HTMLHeadingElement>(null);
  /** "Pakai acuan mirip" goes away once pressed, so the keyboard goes on from the Acuan harga. */
  const applySimilar = () => {
    flushSync(() => model.applySimilar(node.id));
    acuanHeading.current?.focus();
  };
  return (
    <div className="oew-detail" role="row">
      <div className="oew-detail-cell" role="cell">
        <section className="oew-detail-prices" aria-label={`Harga satuan ${row.number}`}>
          <h3>Harga satuan</h3>
          {(["material", "service"] as const).map((key) => (
            <label key={key} className="oew-price-field">
              <span>
                {key === "material" ? "Material" : "Jasa"} / {unit}
              </span>
              <input
                inputMode="decimal"
                disabled={model.readOnly}
                placeholder="0"
                value={shown[key]}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => change(key, e.target.value)}
              />
            </label>
          ))}
          <div className="oew-price-total">
            <span>Total / {unit}</span>
            <strong>{row.price ? rupiah(referencePrice(row.price)) : "–"}</strong>
          </div>
          {error && (
            <p className="oew-entry-error" id={errorId} role="alert">
              {error}
            </p>
          )}
          {row.typed && (
            <div className="oew-detail-typed">
              <Badge tone="info">
                <PencilSimple size={12} weight="bold" aria-hidden="true" /> Diketik
              </Badge>
              {aid?.price && !model.readOnly && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    model.setPrice(node.id, undefined);
                    setOwn(null);
                    setError("");
                  }}
                >
                  Pakai acuan
                </button>
              )}
            </div>
          )}
        </section>
        <section className="oew-detail-refs" aria-label={`Acuan harga ${row.number}`}>
          {/* Acuan Mirip alone stand in for the Acuan harga until they are used. */}
          {!similarOnly && (
            <h3 ref={acuanHeading} tabIndex={-1}>
              Acuan harga
            </h3>
          )}
          {!aid ? (
            <p className="muted">Menghitung…</p>
          ) : aid.references.length ? (
            <div className="table-scroll">
              <table className="table bank-reference-table">
                <ReferenceHead unit={unit} />
                <tbody>
                  {aid.references.map((item) => (
                    <ReferenceRow
                      key={item.id}
                      item={item}
                      similar={aid.similarIds?.includes(item.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            !similarOnly && <p className="muted">Tidak ada acuan harga</p>
          )}
          {aid?.similarCandidates && (
            <SimilarReferences
              id={`oew-similar-${node.id}`}
              candidates={aid.similarCandidates}
              unit={unit}
              more={aid.references.length > 0}
              onUse={model.readOnly ? undefined : applySimilar}
            />
          )}
          {aid?.similarUnavailable && (
            <p className="oew-similar-unavailable">Acuan mirip tidak tersedia</p>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * The Acuan Mirip of an Item found and not used yet, with the columns of Acuan harga and one
 * "Pakai acuan mirip". `more`: they come on top of a harga from the words' references.
 */
function SimilarReferences({
  id,
  candidates,
  unit,
  more,
  onUse,
}: {
  id: string;
  candidates: readonly HistoricalItem[];
  unit: string;
  more: boolean;
  /** Absent where the OE only reads. */
  onUse: (() => void) | undefined;
}) {
  return (
    <div className="oew-detail-similar">
      <h3 id={id}>{`${more ? "+" : ""}${candidates.length} acuan mirip`}</h3>
      <div className="table-scroll">
        <table className="table bank-reference-table" aria-labelledby={id}>
          <ReferenceHead unit={unit} />
          <tbody>
            {candidates.map((item) => (
              <ReferenceRow key={item.id} item={item} />
            ))}
          </tbody>
        </table>
      </div>
      {onUse && (
        <div className="oew-similar-use">
          <button type="button" className="btn small" onClick={onUse}>
            Pakai acuan mirip
          </button>
        </div>
      )}
    </div>
  );
}
