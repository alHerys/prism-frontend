import { useState } from "react";
import { FUNGSI } from "../../../shared/kernel/fungsi";
import { errorMessage } from "../../../shared/kernel/error-message";
import { Field } from "../../../shared/ui/field";
import { Modal } from "../../../shared/ui/modal";
import { SelectField } from "../../../shared/ui/select-field";
import { useToast } from "../../../shared/ui/toast-provider";
import { procurementCategory, type Procurement } from "../domain/models";
import { useProcurementCommands } from "./binding";
import "./procurement.css";

interface ProcurementForm {
  name: string;
  functionName: string;
  goods: boolean;
  services: boolean;
}

const emptyForm: ProcurementForm = { name: "", functionName: "", goods: false, services: false };
const fungsiItems = FUNGSI.map((name) => ({ value: name, label: name }));

/** Tambah pengadaan, for the Pengadaan list and for OE Workspace; the caller decides what follows. */
export function NewProcurementDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (procurement: Procurement) => void;
}) {
  const service = useProcurementCommands();
  const toast = useToast();
  const [form, setForm] = useState<ProcurementForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { goods, services, ...rest } = form;
      const procurement = await service.createProcurement({
        ...rest,
        category: procurementCategory({ goods, services }),
      });
      setForm(emptyForm);
      onCreated(procurement);
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Tambah pengadaan">
      <form onSubmit={create}>
        <Field label="Nama pengadaan" htmlFor="name">
          <input
            id="name"
            required
            maxLength={256}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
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
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Batal
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? "Menyimpan…" : "Buat pengadaan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
