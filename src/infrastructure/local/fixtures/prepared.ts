import type { HistoricalItem } from "../../../modules/historical-prices/domain/models";
import type { PricePair } from "../../../modules/price-deviation/domain/models";
import { syntheticPairs } from "./synthetic/price-files";
/** Pasangan Item prepared for a registered Penawaran; none for any other file. */
export const pairFixtures = (fixtureId: string): PricePair[] => syntheticPairs(fixtureId) ?? [];
export const HISTORICAL_FIXTURES: HistoricalItem[] = ["2024", "2025", "2026"].map(
  (period, index) => ({
    id: `reference-${period}`,
    documentName: `OE-Historis-${period}.xlsx`,
    description: "Pengecatan tangki",
    functionName: "Asset Operation Kalimantan",
    period,
    unit: "m²",
    price: ["85000", "90000", "95000"][index],
    source: "Harga · E5",
    comparable: false,
  }),
);
