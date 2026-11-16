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
 * A Pengadaan still running: its Form A5, OE and Penawaran are uploaded and read, and wait for the
 * Evaluator's review, with no Preferensi and no Hasil Evaluasi yet.
 */
function seedRunningProcurement(store: LocalStore, procurement: SyntheticProcurement) {
  const { id, name, number, functionName, category, createdAt, ownerEstimate } = procurement;
  store.state.procurements.push({
    id,
    name,
    number,
    functionName,
    category,
    createdAt,
    preferenceRevision: 0,
    preferenceConfirmed: false,
  });
  store.event({
    procurementId: id,
    module: "PROCUREMENT",
    type: "CREATED",
    summary: "Pengadaan dibuat",
  });
  const upload = (input: Parameters<typeof makeDocument>[1]) => {
    store.state.documents.push(makeDocument(store, input));
    store.event({
      procurementId: id,
      module: input.kind === "FORM_A5" ? "HEA" : "PRICE_DEVIATION",
      type: "UPLOADED",
      summary: `${input.name} selesai dibaca`,
    });
  };
  for (const vendor of procurement.vendors) {
    store.state.vendors.push({ id: vendor.id, procurementId: id, name: vendor.name });
    upload({
      procurementId: id,
      vendorId: vendor.id,
      kind: "FORM_A5",
      fixtureId: vendor.formA5.fixtureId,
      name: vendor.formA5.fileName,
    });
  }
  if (ownerEstimate)
    upload({
      procurementId: id,
      kind: "OE",
      fixtureId: ownerEstimate.fixtureId,
      name: ownerEstimate.fileName,
    });
  for (const vendor of procurement.vendors)
    if (vendor.offer)
      upload({
        procurementId: id,
        vendorId: vendor.id,
        kind: "OFFER",
        fixtureId: vendor.offer.fixtureId,
        name: vendor.offer.fileName,
      });
}

/**
 * Adds the synthetic Pengadaan. On those with Preferensi the Evaluator has already confirmed the
 * Form A5 and Preferensi; HEA, Peringkat Vendor and Harga Timpang come from the calculators, never
 * from figures kept here. The others are still running.
 */
export function seedSyntheticProcurements(store: LocalStore) {
  for (const procurement of SYNTHETIC_PROCUREMENTS) {
    const { id, name, number, functionName, category, createdAt, preferences } = procurement;
    if (!preferences) {
      seedRunningProcurement(store, procurement);
      continue;
    }
    store.state.procurements.push({
      id,
      name,
      number,
      functionName,
      category,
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
