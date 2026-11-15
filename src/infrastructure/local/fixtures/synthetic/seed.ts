import { makeDocument } from "../../documents/documents";
import { buildHEA } from "../../evaluations/hea";
import type { LocalStore } from "../../state/store";
import { copy } from "../../../../shared/kernel/validation";
import { SYNTHETIC_PROCUREMENTS } from "./data";

/**
 * Adds the synthetic Pengadaan whose Form A5 and Preferensi the Evaluator has already confirmed.
 * HEA and Peringkat Vendor come from the calculator, never from figures kept here.
 */
export function seedSyntheticProcurements(store: LocalStore) {
  for (const procurement of SYNTHETIC_PROCUREMENTS) {
    const { id, name, number, functionName, createdAt, preferences } = procurement;
    store.state.procurements.push({
      id,
      name,
      number,
      functionName,
      createdAt,
      preferences: copy(preferences),
      preferenceRevision: 1,
      preferenceConfirmed: true,
    });
    const documents = procurement.vendors.map((vendor) => {
      store.state.vendors.push({ id: vendor.id, procurementId: id, name: vendor.name });
      const document = makeDocument(store, {
        procurementId: id,
        vendorId: vendor.id,
        kind: "FORM_A5",
        fixtureId: vendor.formA5.fixtureId,
        name: vendor.formA5.fileName,
      });
      // Confirmed as read; a printed total that differs is acknowledged by the Evaluator.
      document.status = "CONFIRMED";
      document.acknowledged = true;
      return document;
    });
    store.state.documents.push(...documents);
    store.event({
      procurementId: id,
      module: "PROCUREMENT",
      type: "CREATED",
      summary: "Pengadaan contoh siap evaluasi tersedia",
    });
    store.event({
      procurementId: id,
      module: "HEA",
      type: "CONFIRMED",
      summary: "Form A5 dan preferensi pada data contoh telah dikonfirmasi",
    });
    buildHEA(
      store,
      id,
      documents.map((document) => document.id),
    );
  }
}
