import { makeDocument } from "../../documents/documents";
import { buildHEA } from "../../evaluations/hea";
import { buildDeviation } from "../../evaluations/price-deviation";
import type { LocalStore } from "../../state/store";
import { copy } from "../../../../shared/kernel/validation";
import { SYNTHETIC_PROCUREMENTS } from "./data";
import type { SyntheticProcurement } from "./data";
import { PRICE_GROUP } from "./price-files";

/**
 * The OE and each Penawaran of a Pengadaan, with the price group chosen and every Pasangan Item
 * confirmed, then one Hasil Evaluasi Harga Timpang per Penawaran from the calculation.
 */
function seedPriceDeviation(store: LocalStore, procurement: SyntheticProcurement) {
  const { id, ownerEstimate } = procurement;
  if (!ownerEstimate) return;
  const confirmed = (document: ReturnType<typeof makeDocument>) => {
    document.status = "CONFIRMED";
    document.acknowledged = true;
    document.selectedGroup = PRICE_GROUP;
    document.revision = 2;
    document.pairs.forEach((pair) => {
      pair.confirmed = pair.matched;
    });
    if (document.offerSpreadsheet) {
      document.offerSpreadsheet.status = "CONFIRMED";
      document.offerSpreadsheet.acknowledged = true;
    }
    store.state.documents.push(document);
    return document;
  };
  const oe = confirmed(
    makeDocument(store, {
      procurementId: id,
      kind: "OE",
      fixtureId: ownerEstimate.fixtureId,
      name: ownerEstimate.fileName,
    }),
  );
  const offers = procurement.vendors.flatMap((vendor) =>
    vendor.offer
      ? [
          confirmed(
            makeDocument(store, {
              procurementId: id,
              vendorId: vendor.id,
              kind: "OFFER",
              fixtureId: vendor.offer.fixtureId,
              name: vendor.offer.fileName,
            }),
          ),
        ]
      : [],
  );
  store.event({
    procurementId: id,
    module: "PRICE_DEVIATION",
    type: "CONFIRMED",
    summary: "Sumber dan pasangan harga pada data contoh telah dikonfirmasi",
  });
  for (const offer of offers) buildDeviation(store, id, oe.id, offer.id);
}

/**
 * Adds the synthetic Pengadaan whose Form A5 and Preferensi the Evaluator has already confirmed.
 * HEA, Peringkat Vendor and Harga Timpang come from the calculators, never from figures kept here.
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
    seedPriceDeviation(store, procurement);
  }
}
