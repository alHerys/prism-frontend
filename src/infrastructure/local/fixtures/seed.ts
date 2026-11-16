import { makeDocument } from "../documents/documents";
import { buildBankSnapshot, buildEstimate } from "../historical/historical";
import type { LocalStore } from "../state/store";
import { seedSyntheticProcurements } from "./synthetic/seed";
// Prepared records only seed the fixture session; new uploads still require confirmation.
/** The historical OE of the Bank Data OE Pengadaan, published and checked for comparability. */
function prepareBankData(store: LocalStore) {
  for (const item of store.state.historicalItems) {
    const document = makeDocument(store, {
      procurementId: "proc-tank",
      kind: "HISTORICAL_OE",
      fixtureId: `history-${item.period}`,
      name: item.documentName,
      functionName: item.functionName,
      period: item.period,
    });
    document.status = "CONFIRMED";
    document.published = true;
    store.state.documents.push(document);
  }
  store.state.historicalItems.forEach((item) => {
    item.comparable = true;
  });
  const referenceIds = store.state.historicalItems.map((item) => item.id);
  store.event({
    module: "BANK",
    type: "CONFIRMED",
    summary: "Kesebandingan tiga referensi OE contoh telah diperiksa",
  });
  buildBankSnapshot(store, referenceIds);
  buildEstimate(store, {
    description: "Pengecatan tangki",
    unit: "m²",
    quantity: "10",
    referenceIds,
  });
}
export function initializeSession(store: LocalStore, seed: boolean, prepared: boolean) {
  if (seed) {
    store.state.procurements = [
      {
        id: "proc-tank",
        name: "Pengecatan Tangki Penyimpanan",
        number: "PRC-2026-002",
        functionName: "Asset Operation Kalimantan",
        category: "Jasa",
        createdAt: "2026-09-29T10:00:00+07:00",
        preferenceRevision: 0,
        preferenceConfirmed: false,
      },
    ];
  }
  if (seed && prepared) {
    prepareBankData(store);
    seedSyntheticProcurements(store);
  }
  store.updateView();
}
