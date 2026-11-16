import { reviewedPreferences, confirmedPreferences } from "../../../modules/hea/domain/preferences";
import type { Preferences } from "../../../modules/hea/domain/models";
import { decimalHEACalculator } from "../../../modules/hea/infrastructure/decimal-calculator";
import { snapshot } from "./snapshots";
import type { LocalStore } from "../state/store";
import type { LocalDocumentRecord } from "../state/state";
import { ensureCurrentDocument } from "../../../modules/documents/domain/replacement";
import { DomainError, copy } from "../../../shared/kernel/validation";
export async function setPreferences(
  store: LocalStore,
  procurementId: string,
  values: Preferences,
  expectedRevision: number,
) {
  const p = store.proc(procurementId);
  store.check(p.preferenceRevision, expectedRevision);
  const reviewed = reviewedPreferences(p, values);
  if (!reviewed) return copy(p);
  Object.assign(p, reviewed);
  store.event({
    procurementId,
    module: "HEA",
    type: "CORRECTED",
    summary: "Preferensi pengadaan diperbarui",
  });
  store.emit();
  return copy(p);
}
export async function confirmPreferences(
  store: LocalStore,
  procurementId: string,
  expectedRevision: number,
) {
  return store.transaction(() => {
    const p = store.proc(procurementId);
    store.check(p.preferenceRevision, expectedRevision);
    const confirmed = confirmedPreferences(p);
    if (!confirmed) return copy(p);
    Object.assign(p, confirmed);
    store.event({
      procurementId,
      module: "HEA",
      type: "CONFIRMED",
      summary: "Preferensi pengadaan dikonfirmasi",
    });
    refreshHEA(store, procurementId);
    store.emit();
    return copy(p);
  });
}
export async function evaluateHEA(store: LocalStore, procurementId: string, documentIds: string[]) {
  return store.transaction(() => buildHEA(store, procurementId, documentIds));
}
const current = (d: { removedAt?: string; supersededBy?: string }) =>
  !d.removedAt && !d.supersededBy;
/**
 * Recalculates HEA from every confirmed current Form A5 of the Pengadaan, as Pertamina mode does.
 * Call it inside the transaction of the change that may alter the result.
 */
export function refreshHEA(store: LocalStore, procurementId: string) {
  const p = store.proc(procurementId);
  if (!p.preferenceConfirmed || !p.preferences) return undefined;
  const vendors = store.state.vendors.filter((v) => v.procurementId === procurementId);
  const docs = store.state.documents.filter(
    (d) =>
      d.procurementId === procurementId &&
      d.kind === "FORM_A5" &&
      current(d) &&
      d.status === "CONFIRMED" &&
      d.reviewed &&
      vendors.some((v) => v.id === d.vendorId),
  );
  return docs.length ? calculatedHEA(store, procurementId, docs) : undefined;
}
/** Evaluates the Form A5 the Evaluator selected, which may leave Vendors out. */
export function buildHEA(store: LocalStore, procurementId: string, documentIds: string[]) {
  const p = store.proc(procurementId);
  if (!p.preferenceConfirmed || !p.preferences)
    throw new DomainError("PREFERENCES_REQUIRED", "Konfirmasi preferensi sebelum evaluasi.");
  if (!documentIds.length) throw new DomainError("REQUIRED", "Pilih dokumen yang akan dievaluasi.");
  const selected = [...new Set(documentIds)].map((id) => store.doc(id));
  selected.forEach(ensureCurrentDocument);
  if (selected.some((d) => d.procurementId !== procurementId || d.kind !== "FORM_A5"))
    throw new DomainError("WRONG_SCOPE", "Pilihan dokumen tidak sesuai pengadaan.");
  if (new Set(selected.map((d) => d.vendorId)).size !== selected.length)
    throw new DomainError("DUPLICATE", "Pilih satu Form A5 untuk setiap vendor.");
  if (selected.some((d) => d.status !== "CONFIRMED" || !d.reviewed))
    throw new DomainError("CONFIRMATION_REQUIRED", "Konfirmasi seluruh dokumen terpilih.");
  // Session order keeps the recorded inputs the same however the selection was listed.
  const docs = store.state.documents.filter((d) => selected.includes(d));
  return calculatedHEA(store, procurementId, docs);
}
function calculatedHEA(store: LocalStore, procurementId: string, docs: LocalDocumentRecord[]) {
  const p = store.proc(procurementId);
  const rows = decimalHEACalculator
    .evaluate(
      docs.map((d) => ({
        vendorId: d.vendorId!,
        vendorName: store.state.vendors.find((v) => v.id === d.vendorId)!.name,
        source: d.name,
        values: d.reviewed!,
      })),
      p.preferences!,
    )
    // Field order of the recorded result stays as before.
    .map(({ vendorId, vendorName, rank, hea, calculation, source }) => ({
      vendorId,
      vendorName,
      rank,
      hea,
      calculation,
      source,
    }));
  const excluded = store.state.vendors
    .filter((v) => v.procurementId === procurementId && !docs.some((d) => d.vendorId === v.id))
    .map((v) => v.name);
  const inputs = { procurement: copy(p), documents: copy(docs) };
  // The same inputs give the same result; repeating a trigger does not record a new one.
  const latest = store.state.snapshots.find(
    (s) => s.module === "HEA" && s.procurementId === procurementId,
  );
  if (
    latest &&
    sameJSON({ inputs, excluded }, { inputs: latest.inputs, excluded: latest.excluded })
  )
    return copy(latest);
  return snapshot(store, {
    procurementId,
    module: "HEA",
    rows,
    excluded,
    status: excluded.length ? "PARTIAL" : "COMPLETE",
    inputs,
    policy:
      "Kebijakan evaluasi provisional; TKDN barang ≥ 25%, jasa ≥ 30%; preferensi dikonfirmasi evaluator.",
  });
}
const sameJSON = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
