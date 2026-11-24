// Bank Data OE preview: Kalkulator OE and OE Workspace on the /bank route. Data lives in memory
// only and is lost on reload; nothing is sent to the server.
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { FUNGSI } from "../../../../shared/kernel/fungsi";
import { Field } from "../../../../shared/ui/field";
import { Modal } from "../../../../shared/ui/modal";
import { SelectField } from "../../../../shared/ui/select-field";
import { useToast } from "../../../../shared/ui/toast-provider";
import { UploadZone } from "../../../../shared/ui/upload-zone";
import { useHistoricalPricesData } from "../binding";
import "../bank.css";
import "./prototype.css";
import {
  INITIAL_DOCS,
  STATUS_BY_NUMBER,
  sampleDone,
  sampleDraft,
  type HistoricalDoc,
  type ProtoProcurement,
} from "./data";
import { VariantA as Home, type HomeProps } from "./Home";
import { Workspace } from "./Workspace";

export function BankPrototype() {
  const state = useHistoricalPricesData();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const screen = params.get("layar") ?? "";
  const tab = params.get("tab") ?? "";
  const workspaceId = params.get("pengadaan");

  const [procurements, setProcurements] = useState<ProtoProcurement[]>([]);
  useEffect(() => {
    if (procurements.length || !state.procurements.length) return;
    setProcurements(
      state.procurements.map((p) => {
        const hasOe = state.documents.some(
          (d) => d.procurementId === p.id && d.kind === "OE" && !d.removedAt && !d.supersededBy,
        );
        const status = hasOe ? "uploaded" : (STATUS_BY_NUMBER[p.number] ?? "none");
        return {
          id: p.id,
          name: p.name,
          number: p.number,
          functionName: p.functionName,
          status,
          tree: status === "draft" ? sampleDraft() : status === "done" ? sampleDone() : [],
        };
      }),
    );
  }, [state.procurements, state.documents, procurements.length]);
  const [docs, setDocs] = useState<HistoricalDoc[]>(INITIAL_DOCS);
  const [addOpen, setAddOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v === null ? p.delete(k) : p.set(k, v)));
    setParams(p);
  };
  const openWorkspace = (id: string) => go({ layar: "workspace", pengadaan: id });
  const backFromWorkspace = () => go({ pengadaan: null, layar: "pilih" });

  const workspace = useMemo(
    () => (screen === "workspace" ? procurements.find((p) => p.id === workspaceId) : undefined),
    [screen, procurements, workspaceId],
  );

  const homeProps: HomeProps = {
    procurements,
    docs,
    screen,
    tab,
    go,
    openWorkspace,
    openAddHistorical: () => setAddOpen(true),
    openNewProcurement: () => setNewOpen(true),
  };

  return (
    <>
      <Home {...homeProps} />
      {workspace && workspace.status !== "uploaded" && (
        <Workspace
          key={workspace.id}
          procurement={workspace}
          choices={procurements.filter((p) => p.status !== "uploaded")}
          mode="B"
          onBack={backFromWorkspace}
          onSwitch={openWorkspace}
          onChange={(tree, status) =>
            setProcurements((list) =>
              list.map((p) => (p.id === workspace.id ? { ...p, tree, status } : p)),
            )
          }
          onDiscard={() => {
            setProcurements((list) =>
              list.map((p) => (p.id === workspace.id ? { ...p, tree: [], status: "none" } : p)),
            );
            toast("Draft OE dihapus.");
            backFromWorkspace();
          }}
        />
      )}
      <AddHistoricalDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        existing={docs.map((d) => d.name)}
        onAdd={(names) => {
          setDocs((list) => [
            ...list,
            ...names.map((name, i) => ({
              id: `new-${Date.now()}-${i}`,
              name,
              state: "draft" as const,
            })),
          ]);
          toast(`${names.length} Draft OE Historis ditambahkan.`);
          setAddOpen(false);
        }}
      />
      <NewProcurementDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        count={procurements.length}
        onCreate={(p) => {
          setProcurements((list) => [p, ...list]);
          setNewOpen(false);
          openWorkspace(p.id);
        }}
      />
    </>
  );
}

export default BankPrototype;

/* ---------------- Tambah OE Historis: Drive link above, upload below ---------------- */

const DRIVE_FILES = [
  { name: "OE-Kilang-Balikpapan-2024.xlsx", use: "Draft" },
  { name: "OE-Terminal-Samarinda-2023 (Google Sheets)", use: "Draft" },
  { name: "OE-Historis-2025.xlsx", use: "Sudah ada" },
  { name: "Notulen-rapat.pdf", use: "Tidak dipakai" },
] as const;

function AddHistoricalDialog({
  open,
  onOpenChange,
  existing,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  existing: string[];
  onAdd: (names: string[]) => void;
}) {
  const toast = useToast();
  const [link, setLink] = useState("");
  const [phase, setPhase] = useState<"idle" | "checking" | "checked">("idle");
  useEffect(() => {
    if (!open) {
      setLink("");
      setPhase("idle");
    }
  }, [open]);
  const taken = DRIVE_FILES.filter((f) => f.use === "Draft");
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah OE Historis"
      className="oe-add-historical"
    >
      <div className="oe-drive">
        <label htmlFor="oe-drive-link" className="oe-drive-label">
          <GoogleDriveLogo size={20} aria-hidden="true" /> Link Google Drive
        </label>
        <div className="oe-drive-row">
          <input
            id="oe-drive-link"
            placeholder="https://drive.google.com/drive/folders/…"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setPhase("idle");
            }}
          />
          <button
            type="button"
            className="btn"
            disabled={!link.trim() || phase === "checking"}
            onClick={() => {
              setPhase("checking");
              setTimeout(() => setPhase("checked"), 700);
            }}
          >
            {phase === "checking" ? <CircleNotch size={16} className="spin" /> : null}
            Periksa folder
          </button>
        </div>
        {phase === "checked" && (
          <div className="oe-drive-files">
            <ul>
              {DRIVE_FILES.map((f) => (
                <li key={f.name} data-use={f.use}>
                  <span>{f.name}</span>
                  <span className={`badge ${f.use === "Draft" ? "warning" : ""}`}>{f.use}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn primary"
              onClick={() => onAdd(taken.map((f) => f.name))}
            >
              Ambil {taken.length} berkas
            </button>
          </div>
        )}
      </div>
      <div className="oe-or" role="separator">
        <span>atau</span>
      </div>
      <UploadZone
        accept=".xlsx"
        multiple
        ariaLabel="Pilih file"
        onFiles={(files) => {
          const fresh = files.filter((f) => !existing.includes(f.name)).map((f) => f.name);
          if (fresh.length < files.length) toast("Berkas yang sudah ada tidak diambil.", true);
          if (fresh.length) onAdd(fresh);
        }}
      >
        <strong>Tarik OE ke sini</strong>
        <span className="muted">XLSX · maksimal 10 MiB</span>
      </UploadZone>
    </Modal>
  );
}

/* ---------------- Tambah pengadaan: the existing dialog, then straight into the Workspace ---------------- */

const fungsiItems = FUNGSI.map((name) => ({ value: name, label: name }));

function NewProcurementDialog({
  open,
  onOpenChange,
  count,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  count: number;
  onCreate: (p: ProtoProcurement) => void;
}) {
  const [form, setForm] = useState({ name: "", functionName: "", goods: false, services: false });
  useEffect(() => {
    if (!open) setForm({ name: "", functionName: "", goods: false, services: false });
  }, [open]);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Tambah pengadaan">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.functionName || !(form.goods || form.services)) return;
          onCreate({
            id: `proto-${Date.now()}`,
            name: form.name,
            number: `PRC-2026-${String(40 + count).padStart(3, "0")}`,
            functionName: form.functionName,
            status: "none",
            tree: [],
          });
        }}
      >
        <Field label="Nama pengadaan" htmlFor="oe-new-name">
          <input
            id="oe-new-name"
            required
            maxLength={256}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Fungsi" htmlFor="oe-new-fungsi">
          <SelectField
            id="oe-new-fungsi"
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
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Batal
          </button>
          <button className="btn primary">Buat pengadaan</button>
        </div>
      </form>
    </Modal>
  );
}
