import { useId, useState } from "react";
import { Field } from "../../../shared/ui/field";
import { Modal } from "../../../shared/ui/modal";

/** "Simpan skenario": a required Nama and an optional Catatan. */
export function WhatIfSaveDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves once the Skenario Tersimpan is stored. */
  onSave: (input: { name: string; note: string }) => Promise<void>;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Each opening starts empty.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName("");
      setNote("");
      setError(undefined);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Simpan skenario"
      fallbackFocus="#main-content"
    >
      <form
        className="what-if-save-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          setError(undefined);
          try {
            await onSave({ name, note });
            onOpenChange(false);
          } catch (failure) {
            setError(failure instanceof Error ? failure.message : "Skenario tidak tersimpan.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Nama" htmlFor={`${id}-name`} error={error}>
          <input
            id={`${id}-name`}
            required
            autoFocus
            autoComplete="off"
            maxLength={120}
            value={name}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-name-error` : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Catatan (opsional)" htmlFor={`${id}-note`}>
          <textarea
            id={`${id}-note`}
            rows={3}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Batal
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim() || busy}>
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  );
}
