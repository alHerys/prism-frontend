import { buildBankSnapshot, buildEstimate, publishDocument } from "../historical/historical";
import { historicalDocument } from "../historical/historical-upload";
import { registry } from "./registry";
import { SYNTHETIC_HISTORICAL_OE } from "./synthetic/historical-oe";
import { syntheticReading } from "./synthetic/price-sheets";
import type { LocalStore } from "../state/store";
import { seedSyntheticProcurements } from "./synthetic/seed";
// Prepared records only seed the fixture session; new uploads still require confirmation.
/** The OE Historis 2024–2026, read from their files, published and checked for comparability. */
function prepareBankData(store: LocalStore) {
  for (const { period, functionName, work } of SYNTHETIC_HISTORICAL_OE) {
    const { fixtureId, fileName } = work.ownerEstimate!;
    const file = registry.find((f) => f.id === fixtureId)!;
    const document = historicalDocument(
      store.id("doc"),
      fixtureId,
      fileName,
      file.sha256,
      syntheticReading(fixtureId)!,
    );
    const confirmed = Object.assign(document, {
      functionName,
      period,
      status: "CONFIRMED" as const,
    });
    store.state.documents.push(confirmed);
    publishDocument(store, confirmed);
  }
  store.state.historicalItems.forEach((item) => {
    item.comparable = true;
  });
  const painting = store.state.historicalItems.filter((item) => item.unit === "m²");
  buildBankSnapshot(
    store,
    painting.map((item) => item.id),
  );
  buildEstimate(store, {
    description: "Pengecatan tangki",
    unit: "m²",
    quantity: "10",
    referenceIds: painting.map((item) => item.id),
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
