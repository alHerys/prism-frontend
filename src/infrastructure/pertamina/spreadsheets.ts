import type { LocalStore } from "../local/state/store";
import type { PertaminaCatalog } from "./catalog";
import type { EvaluationCoordinator } from "./evaluations";
import { createOwnerEstimateAdapter } from "../local/documents/owner-estimate";
import { createOfferSpreadsheetAdapter } from "../local/documents/offer-spreadsheet";
import { recognizeSource } from "./sources";

export function createPertaminaSpreadsheets(
  store: LocalStore,
  catalog: PertaminaCatalog,
  evaluations: EvaluationCoordinator,
) {
  const saved = (documentId: string) => {
    const document = store.doc(documentId);
    document.status = "CONFIRMED";
    evaluations.refreshPrice(document.procurementId);
  };
  const published = (documentId: string) => {
    const document = store.doc(documentId);
    if (document.kind === "OFFER") {
      for (const older of store.state.documents)
        if (
          older.id !== document.id &&
          older.procurementId === document.procurementId &&
          older.vendorId === document.vendorId &&
          older.kind === "OFFER" &&
          !older.removedAt &&
          !older.supersededBy
        )
          older.supersededBy = document.id;
    }
    evaluations.refreshPrice(document.procurementId);
  };
  const oe = createOwnerEstimateAdapter(store, { saved, published }),
    offer = createOfferSpreadsheetAdapter(store, { saved, published });
  const ownerEstimate = {
    ...oe,
    prepare: async (...args: Parameters<typeof oe.prepare>) => {
      const known = await recognizeSource(catalog, args[0], "OE");
      return oe.prepare(known.file, args[1]);
    },
    saveAndConfirm: (input: Parameters<typeof oe.saveAndConfirm>[0]) =>
      oe.saveAndConfirm({ ...input, acknowledged: true }),
  };
  const offerSpreadsheet = {
    ...offer,
    prepare: async (...args: Parameters<typeof offer.prepare>) => {
      const known = await recognizeSource(catalog, args[0], "OFFER");
      return offer.prepare(known.file, args[1]);
    },
    saveAndConfirm: (input: Parameters<typeof offer.saveAndConfirm>[0]) =>
      offer.saveAndConfirm({ ...input, acknowledged: true }),
  };

  return { ownerEstimate, offerSpreadsheet };
}
