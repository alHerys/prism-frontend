import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";

export const heaPath = (procurementId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}/hea`;

/** Confirmed current Form A5 of the Pengadaan's Vendors, as the browser's `refreshHEA` picks them. */
function eligible(store: LocalStore, procurementId: string) {
  const vendors = store.state.vendors.filter((v) => v.procurementId === procurementId);
  return store.state.documents.filter(
    (d) =>
      d.procurementId === procurementId &&
      d.kind === "FORM_A5" &&
      !d.removedAt &&
      !d.supersededBy &&
      d.status === "CONFIRMED" &&
      d.reviewed &&
      vendors.some((v) => v.id === d.vendorId),
  );
}

/** Asks the server to calculate HEA from these Form A5, at the revisions the page holds. */
export function calculateOnServer<T>(
  client: HttpClient,
  store: LocalStore,
  procurementId: string,
  documentIds: readonly string[],
  read: (value: unknown) => T,
) {
  const p = store.proc(procurementId);
  return client.request(`${heaPath(procurementId)}/evaluations`, {
    method: "POST",
    body: {
      expected_preferences_revision: p.preferenceRevision,
      documents: documentIds.map((id) => ({
        document_id: id,
        expected_revision: store.doc(id).revision,
      })),
    },
    read,
  });
}

/**
 * The server runtime's `refreshHEA`: after a change that may alter HEA (Preferensi confirmed, a
 * Form A5 confirmed or removed, a Vendor added), the server calculates from every confirmed
 * current Form A5, as the browser runtime does. Nothing happens without confirmed Preferensi or
 * Form A5. The same inputs give the latest result back. A refusal leaves the change standing.
 */
export async function refreshServerHEA(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  procurementId: string,
) {
  const p = store.state.procurements.find((x) => x.id === procurementId);
  if (!p?.preferenceConfirmed || !p.preferences) return;
  const documents = eligible(store, procurementId);
  if (!documents.length) return;
  try {
    await calculateOnServer(
      client,
      store,
      procurementId,
      documents.map((d) => d.id),
      () => undefined,
    );
  } catch (error) {
    // An ended session already shows its dialog; the change itself was saved.
    if (!(error instanceof ServerError)) throw error;
    return;
  }
  await reload().catch(() => undefined);
}
