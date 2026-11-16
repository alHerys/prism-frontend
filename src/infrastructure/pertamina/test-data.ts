import { createHash } from "node:crypto";
import { registry } from "../local/fixtures/registry";
import { syntheticReading } from "../local/fixtures/synthetic/price-sheets";
import type { PertaminaCatalog } from "./catalog";

// The standard-mode synthetic OE and one of its Penawaran stand in for the Pertamina price files.
const PRICE_FILES = { OE: "oe-pipa-penyalur", OFFER: "bid-tanjung-arus" } as const;

// Independently authored data. No original document data belongs in this helper.
export const syntheticCostComponents = () => ({
  goods: [
    { name: "Material sintetis", domestic: "300", foreign: "400", total: "700" },
    { name: "Peralatan sintetis", domestic: "200", foreign: "100", total: "300" },
  ],
  services: [{ name: "Manajemen sintetis", domestic: "160", foreign: "240", total: "400" }],
  printed: {
    goods: { domestic: "500", foreign: "500", total: "1000" },
    services: { domestic: "160", foreign: "240", total: "400" },
    combined: { domestic: "660", foreign: "740", total: "1400" },
    offerTotal: "1405",
  },
});
export function syntheticCatalog(): PertaminaCatalog {
  const a5 = ["A", "B"].map((key, index) => {
    const sha256 = createHash("sha256").update(`%PDF-1.7\n% Synthetic ${key}\n%%EOF`).digest("hex");
    return {
      sourceId: `HEA-00${index + 1}`,
      candidate: {
        sha256,
        vendorName: `Penyedia ${key}`,
        values: {
          hpb: index ? "1200" : "1000",
          hpj: "400",
          knb: "5",
          tkdn_barang: "0.5",
          tkdn_jasa: "0.4",
          // Penyedia A prints a Komponen Biaya table; Penyedia B does not.
          ...(index ? {} : { komponen_biaya: syntheticCostComponents() }),
        },
        sources: [{ field: "hpb", location: "Halaman 1", quote: "Synthetic source" }],
        warnings: index ? [] : ["Periksa subtotal sumber."],
      },
    };
  });
  return {
    version: 1,
    procurementName: "Pekerjaan sintetis",
    functionName: "RELIABILITY & PROJECT DEVELOPMENT - REGIONAL KALIMANTAN",
    preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
    a5,
    referenceHash: "f".repeat(64),
    sources: [
      ...a5.map((a) => ({
        id: a.sourceId,
        name: `${a.sourceId}.pdf`,
        sha256: a.candidate.sha256,
        path: `/_pertamina/source/${a.sourceId}`,
        kind: "FORM_A5" as const,
      })),
      ...(["OE", "OFFER"] as const).map((kind, index) => ({
        id: `PD-00${index + 1}`,
        name: `${kind}.xlsx`,
        sha256: registry.find((s) => s.id === PRICE_FILES[kind])!.sha256,
        path: `/_pertamina/source/PD-00${index + 1}`,
        kind,
      })),
    ],
    priceRows: [
      {
        description: "Komponen sintetis",
        category: "MATERIAL",
        unit: "m",
        oe: "100",
        offer: "125",
        percentageAgainstOE: "1.25",
        classification: "TIMPANG",
      },
    ],
    priceSummary: {
      sections: {},
      totals: {
        oe: { MATERIAL: "0", SERVICE: "0" },
        offer: { MATERIAL: "0", SERVICE: "0" },
      },
      combined: { oe: "0", offer: "0" },
    },
  };
}
export const syntheticSheets = () => ({
  oe: structuredClone(syntheticReading(PRICE_FILES.OE)!),
  offer: structuredClone(syntheticReading(PRICE_FILES.OFFER)!),
});
