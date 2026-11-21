import type { A5PublicationPort } from "../../../modules/documents/application/intake-ports";
import type { IntakeItem } from "../../../modules/documents/domain/intake";
import { intakeWarnings, validateIntakeDraft } from "../../../modules/documents/domain/intake";
import { vendorNameKey } from "../../../shared/kernel/vendor-name";
import { DomainError, copy } from "../../../shared/kernel/validation";
import { toLocalDocument } from "../documents/document-mapping";
import type { LocalStore } from "../state/store";

export function createA5Publication(
  store: LocalStore,
  afterPublish?: (procurementId: string) => void,
): A5PublicationPort {
  return {
    existing: (procurementId) =>
      store.state.vendors
        .filter((v) => v.procurementId === procurementId)
        .map((v) => {
          const d = store.state.documents.find(
            (d) =>
              d.procurementId === procurementId &&
              d.vendorId === v.id &&
              d.kind === "FORM_A5" &&
              !d.supersededBy &&
              !d.removedAt,
          );
          return {
            id: v.id,
            name: v.name,
            document: d
              ? { id: d.id, name: d.name, revision: d.revision, sha256: d.sha256 }
              : undefined,
          };
        }),
    publish: async (procurementId, entry) =>
      store.transaction(() => {
        const { existing, current, candidate } = planA5Publication(store, procurementId, entry);
        const vendor = existing ?? {
          id: store.id("vendor"),
          procurementId,
          name: entry.vendorName.trim(),
          createdAt: new Date().toISOString(),
        };
        const documentId = store.id("doc");
        const document = toLocalDocument({
          id: documentId,
          procurementId,
          vendorId: vendor.id,
          sourceId: entry.source.id,
          name: entry.source.name,
          kind: "FORM_A5",
          uploadedAt: new Date().toISOString(),
          revision: 1,
          status: "CONFIRMED",
          sha256: entry.source.sha256,
          candidateVendorName: candidate.vendorName,
          candidate: copy(candidate.values),
          reviewed: copy(entry.values),
          warnings: intakeWarnings(entry),
          acknowledged: entry.acknowledged,
          sources: copy(candidate.sources),
          groups: [],
          pairs: [],
          published: false,
        });
        // All checks complete before the first mutation; one notification publishes both records.
        if (!existing) store.state.vendors.push(vendor);
        if (current) current.supersededBy = documentId;
        store.state.documents.push(document);
        store.event({
          procurementId,
          module: "PROCUREMENT",
          type: "CONFIRMED",
          summary: `${existing ? "Form A5 diganti" : "Vendor dan Form A5 ditambahkan"}: ${vendor.name}`,
        });
        afterPublish?.(procurementId);
        store.emit();
        return { documentId };
      }),
  };
}

/**
 * Checks a reviewed intake item against the Pengadaan as the page sees it, before anything is
 * written: the Vendor it lands on (if one exists) and the Form A5 it replaces.
 */
export function planA5Publication(store: LocalStore, procurementId: string, entry: IntakeItem) {
  store.proc(procurementId);
  validateIntakeDraft(entry);
  if (!entry.candidate || entry.phase !== "ready" || entry.candidate.sha256 !== entry.source.sha256)
    throw new Error("Kandidat belum valid.");
  const existing = store.state.vendors.find(
    (v) =>
      v.procurementId === procurementId &&
      vendorNameKey(v.name) === vendorNameKey(entry.vendorName),
  );
  if (existing && existing.id !== entry.target?.id)
    throw new DomainError("DUPLICATE", "Vendor sudah terdaftar. Pilih A5 yang digunakan.");
  if (entry.target && (!existing || entry.target.id !== existing.id))
    throw new Error("Vendor tujuan telah berubah. Periksa konflik kembali.");
  const current = existing
    ? store.state.documents.find(
        (d) =>
          d.vendorId === existing.id &&
          d.procurementId === procurementId &&
          d.kind === "FORM_A5" &&
          !d.supersededBy &&
          !d.removedAt,
      )
    : undefined;
  if (
    current?.id !== entry.target?.document?.id ||
    current?.revision !== entry.target?.document?.revision
  )
    throw new DomainError(
      "STALE_REVISION",
      "A5 vendor telah berubah. Pilih kembali dokumen yang digunakan.",
    );
  if (
    store.state.documents.some(
      (d) =>
        d.id !== current?.id &&
        d.procurementId === procurementId &&
        d.sha256 === entry.source.sha256 &&
        !d.supersededBy &&
        !d.removedAt,
    )
  )
    throw new Error("PDF identik sudah terdaftar.");
  return { existing, current, candidate: entry.candidate };
}
