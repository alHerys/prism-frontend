import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { X } from "@phosphor-icons/react/dist/csr/X";
import "../../../shared/styles/focus.css";
import { Button } from "../../../shared/ui/button";
import { Field } from "../../../shared/ui/field";
import { HeaderAction } from "../../../shared/ui/header-action";
import { Modal } from "../../../shared/ui/modal";
import { SelectField } from "../../../shared/ui/select-field";
import { FUNGSI } from "../../../shared/kernel/fungsi";
import { procurementStageLabels } from "../application/stage";
import type { ProcurementSort } from "./procurement-overview";
import { ProcurementPreview, StageDot } from "./ProcurementPreview";
import type { ProcurementListModel } from "./view-models";
import "./procurement.css";

const sorts: [ProcurementSort, string][] = [
  ["terbaru", "Terbaru"],
  ["nama", "A–Z"],
];

const fields = [
  ["name", "Nama pengadaan"],
  ["number", "Nomor pengadaan"],
] as const;

const fungsiItems = FUNGSI.map((name) => ({ value: name, label: name }));

export function ProcurementListView({
  items,
  total,
  search,
  setSearch,
  sort,
  setSort,
  selectedId,
  select,
  openProcurement,
  preview,
  open,
  setOpen,
  form,
  setForm,
  busy,
  create,
}: ProcurementListModel) {
  return (
    <div className="page procurement-list-page">
      <HeaderAction>
        <Button onClick={() => setOpen(true)}>
          <Plus />
          Tambah pengadaan
        </Button>
      </HeaderAction>
      <div className="procurement-split" data-single={preview ? undefined : ""}>
        <section className="procurement-list" aria-label="Daftar pengadaan">
          <div className="procurement-list-head">
            <div className="search procurement-search" data-procurement-search>
              <MagnifyingGlass aria-hidden="true" />
              <input
                aria-label="Cari pengadaan"
                data-workspace-search
                placeholder="Cari pengadaan, vendor, dokumen"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="procurement-search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch("")}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="procurement-list-tools">
              <div className="procurement-sort" role="group" aria-label="Urutkan pengadaan">
                {sorts.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={sort === key}
                    onClick={() => setSort(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="procurement-list-count" role="status">
                {items.length > 0 && `${items.length} pengadaan`}
              </span>
            </div>
          </div>
          {items.length ? (
            <ul className="procurement-rows">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="procurement-row"
                    data-procurement-row={item.id}
                    aria-current={item.id === selectedId ? "true" : undefined}
                    tabIndex={item.id === selectedId ? 0 : -1}
                    onClick={() =>
                      window.matchMedia?.("(max-width: 1023px)").matches
                        ? openProcurement(item.id)
                        : select(item.id)
                    }
                    onDoubleClick={() => openProcurement(item.id)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      openProcurement(item.id);
                    }}
                  >
                    <StageDot stage={item.stage} />
                    <span className="procurement-row-main">
                      <strong>{item.name}</strong>
                      <small>
                        {item.number} · {item.vendorCount} Vendor
                        <span className="sr-only"> · {procurementStageLabels[item.stage]}</span>
                      </small>
                    </span>
                    {item.pending > 0 && (
                      <span className="procurement-review-badge" title="Draft">
                        {item.pending}
                        <span className="sr-only"> Draft</span>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="procurement-list-empty">
              <p role="status">{total ? "Pengadaan tidak ditemukan" : "Belum ada pengadaan"}</p>
              {search && (
                <button type="button" className="procurement-link" onClick={() => setSearch("")}>
                  Hapus pencarian
                </button>
              )}
            </div>
          )}
        </section>
        {preview && (
          <section className="procurement-preview" aria-label="Pratinjau pengadaan">
            <ProcurementPreview overview={preview} />
          </section>
        )}
      </div>
      <Modal open={open} onOpenChange={setOpen} title="Tambah pengadaan">
        <form onSubmit={create}>
          {fields.map(([key, label]) => (
            <Field key={key} label={label} htmlFor={key}>
              <input
                id={key}
                required
                maxLength={256}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </Field>
          ))}
          <Field label="Fungsi" htmlFor="functionName">
            <SelectField
              id="functionName"
              ariaLabel="Fungsi"
              placeholder="Pilih Fungsi"
              items={fungsiItems}
              value={form.functionName}
              onValueChange={(functionName) => setForm({ ...form, functionName })}
            />
          </Field>
          <fieldset className="field procurement-category-field">
            <legend className="field-label">Kategori Pengadaan</legend>
            <div className="procurement-category-options">
              {(
                [
                  ["goods", "Barang"],
                  ["services", "Jasa"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Batal
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? "Menyimpan…" : "Buat pengadaan"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
