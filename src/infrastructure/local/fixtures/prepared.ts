import type { A5Values } from "../../../modules/documents/domain/models";
import type { HistoricalItem } from "../../../modules/historical-prices/domain/models";
import type { PricePair } from "../../../modules/price-deviation/domain/models";
import { SYNTHETIC_A5_FIXTURES } from "./synthetic/form-a5";
import { syntheticPairs } from "./synthetic/price-files";
export const A5_FIXTURES: Record<string, A5Values> = {
  "a5-nusa": {
    hpb: "1000000000",
    hpj: "300000000",
    knb: "25000000",
    tkdn_barang: "0.4",
    tkdn_jasa: "0.3",
  },
  "a5-borneo": {
    hpb: "1040000000",
    hpj: "320000000",
    knb: "18000000",
    tkdn_barang: "0.5",
    tkdn_jasa: "0.35",
    // Invented table whose totals match the five figures above.
    komponen_biaya: {
      goods: [
        {
          name: "Biaya Material Langsung (Bahan Baku)",
          domestic: "430000000",
          foreign: "390000000",
          total: "820000000",
        },
        {
          name: "Biaya Peralatan (Barang Jadi)",
          domestic: "90000000",
          foreign: "130000000",
          total: "220000000",
        },
      ],
      services: [
        { name: "Biaya Manajemen Proyek", domestic: "60000000", foreign: "0", total: "60000000" },
        {
          name: "Biaya Alat Kerja / Fasilitas Kerja",
          domestic: "22000000",
          foreign: "118000000",
          total: "140000000",
        },
        {
          name: "Biaya Konstruksi / Fabrikasi",
          domestic: "30000000",
          foreign: "90000000",
          total: "120000000",
        },
      ],
      printed: {
        goods: { domestic: "520000000", foreign: "520000000", total: "1040000000" },
        services: { domestic: "112000000", foreign: "208000000", total: "320000000" },
        combined: { domestic: "632000000", foreign: "728000000", total: "1360000000" },
        offerTotal: "1378000000",
      },
    },
  },
  ...SYNTHETIC_A5_FIXTURES,
};
export const FIXTURE_PREFERENCES = {
  preferensi_barang: "0.15",
  preferensi_jasa: "0.075",
};
export const PAIR_FIXTURES: PricePair[] = [
  {
    id: "pipe",
    description: "Pipa baja 4 inci",
    category: "MATERIAL",
    unit: "m",
    oe: "100000",
    offer: "125000",
    source: "RAB!E12 / Penawaran!F12",
    matched: true,
    confirmed: false,
    revision: 1,
  },
  {
    id: "install",
    description: "Pemasangan pipa",
    category: "SERVICE",
    unit: "m",
    oe: "50000",
    offer: "55000",
    source: "RAB!E13 / Penawaran!F13",
    matched: true,
    confirmed: false,
    revision: 1,
  },
  {
    id: "valve",
    description: "Katup gate 4 inci",
    category: "MATERIAL",
    unit: "unit",
    oe: "850000",
    offer: "680000",
    source: "RAB!E14 / Penawaran!F14",
    matched: false,
    confirmed: false,
    revision: 1,
  },
];
/** Pasangan Item prepared for a registered Penawaran. */
export const pairFixtures = (fixtureId: string): PricePair[] =>
  syntheticPairs(fixtureId) ?? PAIR_FIXTURES;
export const HISTORICAL_FIXTURES: HistoricalItem[] = ["2024", "2025", "2026"].map(
  (period, index) => ({
    id: `reference-${period}`,
    documentName: `OE-Historis-${period}.xlsx`,
    description: "Pengecatan tangki",
    functionName: "Maintenance",
    period,
    unit: "m²",
    price: ["85000", "90000", "95000"][index],
    source: "Harga · E5",
    comparable: false,
  }),
);
