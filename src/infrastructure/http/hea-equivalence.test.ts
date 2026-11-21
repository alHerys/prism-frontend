import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { A5Values } from "../../modules/documents/domain/models";
import type { Preferences } from "../../modules/hea/domain/models";
import { decimalHEACalculator } from "../../modules/hea/infrastructure/decimal-calculator";
import { roundedMoney } from "../../shared/formatting/display";
import { SYNTHETIC_PROCUREMENTS } from "../local/fixtures/synthetic/data";
import { printedA5Values } from "../local/fixtures/synthetic/form-a5";

/**
 * The frontend side of the HEA equivalence test. The backend test
 * (`tests/test_hea_equivalence.py`) uploads, confirms and calculates the same cases through the
 * HTTP API and compares its results with this file, which the approved browser calculator
 * produces. Regenerate with `UPDATE_HEA_EQUIVALENCE=1 npx vitest run hea-equivalence` and copy
 * the file to the backend's `tests/fixtures/`.
 */
const FILE = resolve(process.cwd(), "src/infrastructure/http/fixtures/hea-equivalence.json");

type Figures = Omit<A5Values, "komponen_biaya">;
interface Case {
  name: string;
  preferences: Preferences;
  /** In upload order. `null`: the Vendor has no confirmed Form A5. */
  vendors: { name: string; values: Figures | null }[];
}

const five = (values: A5Values): Figures => ({
  hpb: values.hpb,
  hpj: values.hpj,
  knb: values.knb,
  tkdn_barang: values.tkdn_barang,
  tkdn_jasa: values.tkdn_jasa,
});
const form = (hpb: string, hpj: string, knb: string, goods: string, services: string) => ({
  hpb,
  hpj,
  knb,
  tkdn_barang: goods,
  tkdn_jasa: services,
});

const CASES: Case[] = [
  // Every synthetic Pengadaan; one without Preferensi gets a pair here.
  ...SYNTHETIC_PROCUREMENTS.map((p) => ({
    name: p.id,
    preferences: p.preferences ?? { preferensi_barang: "0.15", preferensi_jasa: "0.075" },
    vendors: p.vendors.map((v) => ({ name: v.name, values: five(printedA5Values(v.formA5)) })),
  })),
  {
    name: "hpj-rp0",
    preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
    vendors: [
      { name: "PT Barang Saja", values: form("1250000000", "0", "15000000", "0.62", "0") },
      { name: "PT Tanpa Biaya", values: form("0", "0", "125000", "0.5", "0.4") },
      { name: "PT Campuran", values: form("830000000", "415000000", "0", "0.41", "0.33") },
    ],
  },
  {
    name: "tkdn-di-ambang",
    preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
    vendors: [
      {
        name: "PT Tepat Ambang",
        values: form("1000000000", "400000000", "5000000", "0.25", "0.3"),
      },
      {
        name: "PT Di Bawah Ambang",
        values: form("1000000000", "400000000", "5000000", "0.2499", "0.2999"),
      },
      {
        name: "PT Barang Di Bawah",
        values: form("990000000", "410000000", "5000000", "0.2499", "0.45"),
      },
    ],
  },
  {
    name: "nilai-seri",
    preferences: { preferensi_barang: "0.1", preferensi_jasa: "0.05" },
    vendors: [
      { name: "PT Seri Satu", values: form("700000000", "300000000", "1000000", "0.4", "0.35") },
      { name: "PT Lebih Mahal", values: form("700000000", "300000001", "1000000", "0.4", "0.35") },
      { name: "PT Seri Dua", values: form("700000000", "300000000", "1000000", "0.4", "0.35") },
    ],
  },
  {
    name: "vendor-tidak-valid",
    preferences: { preferensi_barang: "0.2", preferensi_jasa: "0.1" },
    vendors: [
      { name: "PT Lengkap", values: form("520000000", "180000000", "2500000", "0.35", "0.4") },
      { name: "PT Belum Dikonfirmasi", values: null },
      { name: "PT Juga Lengkap", values: form("505000000", "190000000", "0", "0.3", "0.31") },
    ],
  },
  {
    name: "pembulatan-setengah",
    preferences: { preferensi_barang: "0.1", preferensi_jasa: "0.1" },
    vendors: [
      { name: "PT Setengah", values: form("1001", "0", "0.5", "0.1", "0") },
      { name: "PT Hampir Setengah", values: form("1001", "0", "0.4999", "0.1", "0") },
    ],
  },
];

/** What the browser calculator gives, inputs in the server's order (newest upload first). */
function expected(c: Case) {
  const confirmed = c.vendors.filter((v) => v.values);
  const rows = decimalHEACalculator.evaluate(
    [...confirmed].reverse().map((v) => ({
      vendorId: v.name,
      vendorName: v.name,
      source: `${v.name}.pdf`,
      values: v.values!,
    })),
    c.preferences,
  );
  const excluded = c.vendors.filter((v) => !v.values).map((v) => v.name);
  return {
    status: excluded.length ? "PARTIAL" : "COMPLETE",
    excluded,
    rows: rows.map((row) => ({
      vendor: row.vendorName,
      rank: row.rank,
      hea: row.hea,
      display: roundedMoney(row.hea),
      calculation: row.calculation,
    })),
  };
}

const build = () => CASES.map((c) => ({ ...c, expected: expected(c) }));

describe("HEA equivalence cases for the server", () => {
  it("are what the approved browser calculator gives", () => {
    const cases = build();
    if (process.env.UPDATE_HEA_EQUIVALENCE)
      writeFileSync(FILE, JSON.stringify(cases, null, 2) + "\n");
    expect(JSON.parse(readFileSync(FILE, "utf8"))).toEqual(cases);
  });
  it("cover HPJ Rp0, TKDN below the threshold, equal HEA and a Vendor left out", () => {
    const cases = build();
    const byName = Object.fromEntries(cases.map((c) => [c.name, c.expected]));
    expect(
      byName["hpj-rp0"].rows.find((r) => r.vendor === "PT Tanpa Biaya")?.calculation,
    ).not.toHaveProperty("tkdnCombined");
    expect(
      byName["tkdn-di-ambang"].rows.find((r) => r.vendor === "PT Di Bawah Ambang"),
    ).toMatchObject({ calculation: { kpb: "0", kpj: "0" } });
    expect(byName["nilai-seri"].rows.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(byName["vendor-tidak-valid"]).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Belum Dikonfirmasi"],
    });
    expect(byName["pembulatan-setengah"].rows.map((r) => r.display)).toEqual([
      "Rp1.001",
      "Rp1.002",
    ]);
  });
});
