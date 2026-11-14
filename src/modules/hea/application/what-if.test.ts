// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createWhatIf } from "./what-if";
import { decimalHEACalculator } from "../infrastructure/decimal-calculator";
import type { A5Values } from "../../documents/domain/models";
import type { ResultRow, Snapshot } from "../../evaluations/domain/models";

// Invented Form A5 figures. HEA strings were checked with Python Decimal (precision 50).
const NUSA_HEA = "1261794759.4224293029478248835170918485030216358352";
const BORNEO_HEA = "1297256720.3920346712743959436875053111633572217659";
const nusa: A5Values = {
  hpb: "1000000000",
  hpj: "300000000",
  knb: "25000000",
  tkdn_barang: "0.4",
  tkdn_jasa: "0.3",
};
// Same five figures as Nusa, printed with a table, so both are Seri.
const kembar: A5Values = {
  ...nusa,
  komponen_biaya: {
    goods: [
      {
        name: "Biaya Material Langsung",
        domestic: "300000000",
        foreign: "500000000",
        total: "800000000",
      },
      { name: "Biaya Peralatan", domestic: "100000000", foreign: "100000000", total: "200000000" },
    ],
    services: [
      { name: "Biaya Manajemen Proyek", domestic: "30000000", foreign: "0", total: "30000000" },
      { name: "Biaya Konstruksi", domestic: "60000000", foreign: "210000000", total: "270000000" },
    ],
    printed: {
      goods: { domestic: "400000000", foreign: "600000000", total: "1000000000" },
      services: { domestic: "90000000", foreign: "210000000", total: "300000000" },
      combined: { domestic: "490000000", foreign: "810000000", total: "1300000000" },
      offerTotal: "1325000000",
    },
  },
};
const borneo: A5Values = {
  hpb: "1040000000",
  hpj: "320000000",
  knb: "18000000",
  tkdn_barang: "0.5",
  tkdn_jasa: "0.35",
  komponen_biaya: {
    goods: [
      {
        name: "Biaya Material Langsung",
        domestic: "430000000",
        foreign: "390000000",
        total: "820000000",
      },
      { name: "Biaya Peralatan", domestic: "90000000", foreign: "130000000", total: "220000000" },
    ],
    services: [
      { name: "Biaya Manajemen Proyek", domestic: "60000000", foreign: "0", total: "60000000" },
      { name: "Biaya Alat Kerja", domestic: "22000000", foreign: "118000000", total: "140000000" },
      { name: "Biaya Konstruksi", domestic: "30000000", foreign: "90000000", total: "120000000" },
    ],
    printed: {
      goods: { domestic: "520000000", foreign: "520000000", total: "1040000000" },
      services: { domestic: "112000000", foreign: "208000000", total: "320000000" },
      combined: { domestic: "632000000", foreign: "728000000", total: "1360000000" },
      offerTotal: "1378000000",
    },
  },
};

interface Offer {
  vendorId: string;
  vendorName: string;
  values: A5Values;
  hea: string;
  rank: number;
}
const offers: Offer[] = [
  { vendorId: "nusa", vendorName: "PT Nusa Teknik Mandiri", values: nusa, hea: NUSA_HEA, rank: 1 },
  { vendorId: "kembar", vendorName: "PT Kembar Sarana", values: kembar, hea: NUSA_HEA, rank: 1 },
  { vendorId: "borneo", vendorName: "PT Borneo Teknik", values: borneo, hea: BORNEO_HEA, rank: 3 },
];

/** A Hasil Evaluasi HEA as the local runtimes save it: rows plus the reviewed Form A5 inputs. */
function hasilEvaluasi(overrides: Partial<Snapshot> = {}, evaluated: Offer[] = offers): Snapshot {
  return {
    id: "result-1",
    procurementId: "proc",
    module: "HEA",
    createdAt: "2026-11-14T02:40:00.000Z",
    status: "COMPLETE",
    rows: evaluated.map((offer): ResultRow => ({
      vendorId: offer.vendorId,
      vendorName: offer.vendorName,
      hea: offer.hea,
      rank: offer.rank,
      source: `Form-A5-${offer.vendorId}.pdf`,
    })),
    excluded: [],
    inputs: {
      procurement: {
        id: "proc",
        name: "Penggantian Jalur Pipa",
        preferences: { preferensi_barang: "0.15", preferensi_jasa: "0.075" },
      },
      documents: evaluated.map((offer) => ({
        id: `a5-${offer.vendorId}`,
        procurementId: "proc",
        vendorId: offer.vendorId,
        kind: "FORM_A5",
        status: "CONFIRMED",
        name: `Form-A5-${offer.vendorId}.pdf`,
        reviewed: offer.values,
      })),
    },
    policy: "Kebijakan contoh",
    ...overrides,
  };
}

const whatIf = createWhatIf(decimalHEACalculator);
function open(snapshots: Snapshot[]) {
  const opened = whatIf.open(snapshots, "proc");
  if (opened.status !== "ready") throw new Error(`What-if tidak terbuka: ${opened.status}`);
  return opened.workspace;
}

describe("Titik Awal", () => {
  it("gives the same TKDN, HEA and ranks as the Hasil Evaluasi when nothing is edited", () => {
    const workspace = open([hasilEvaluasi()]);
    const expected = [
      {
        vendorId: "nusa",
        hea: NUSA_HEA,
        rank: 1,
        tied: true,
        tkdn: { goods: "0.4", services: "0.3" },
      },
      {
        vendorId: "kembar",
        hea: NUSA_HEA,
        rank: 1,
        tied: true,
        tkdn: { goods: "0.4", services: "0.3" },
      },
      {
        vendorId: "borneo",
        hea: BORNEO_HEA,
        rank: 3,
        tied: false,
        tkdn: { goods: "0.5", services: "0.35" },
      },
    ];
    expect(workspace.titikAwal.results).toMatchObject(expected);
    expect(workspace.results).toMatchObject(expected);
    expect(workspace.results.map((row) => row.preference)).toEqual([
      { goods: true, services: true },
      { goods: true, services: true },
      { goods: true, services: true },
    ]);
  });
});

describe("whiteboard figures", () => {
  it("measures each HEA against the Titik Awal and against the lowest HEA", () => {
    const workspace = open([hasilEvaluasi()]);
    expect(workspace.results.map((row) => [row.vendorId, row.heaChange, row.gapToFirst])).toEqual([
      ["nusa", "0", "0"],
      ["kembar", "0", "0"],
      ["borneo", "0", "35461960.9696053683265710601704134626603355859307"],
    ]);
  });
});

describe("Form A5 table", () => {
  it("shows a Vendor without Komponen Biaya at the HPB and HPJ level, split by TKDN", () => {
    const halfRupiah: Offer = {
      vendorId: "setengah",
      vendorName: "PT Setengah Rupiah",
      // 1.000.000.005 × 0,3 = 300.000.001,5 and 7 × 0,5 = 3,5: both round half up.
      values: { hpb: "1000000005", hpj: "7", knb: "0", tkdn_barang: "0.3", tkdn_jasa: "0.5" },
      hea: "1",
      rank: 1,
    };
    const workspace = open([hasilEvaluasi({}, [offers[0], halfRupiah])]);
    expect(workspace.vendors.map((vendor) => vendor.form)).toEqual([
      {
        withoutComponents: true,
        goods: [],
        services: [],
        goodsTotal: { domestic: "400000000", foreign: "600000000", total: "1000000000" },
        servicesTotal: { domestic: "90000000", foreign: "210000000", total: "300000000" },
        combined: { domestic: "490000000", foreign: "810000000", total: "1300000000" },
        knb: "25000000",
        offerTotal: "1325000000",
      },
      {
        withoutComponents: true,
        goods: [],
        services: [],
        goodsTotal: { domestic: "300000002", foreign: "700000003", total: "1000000005" },
        servicesTotal: { domestic: "4", foreign: "3", total: "7" },
        combined: { domestic: "300000006", foreign: "700000006", total: "1000000012" },
        knb: "0",
        offerTotal: "1000000012",
      },
    ]);
  });

  it("adds every total up from the Komponen Biaya lines, not from the printed totals", () => {
    const misprinted: A5Values = {
      ...borneo,
      komponen_biaya: {
        ...borneo.komponen_biaya!,
        goods: [
          // Printed Biaya Total is Rp1 short of its two parts.
          {
            name: "Biaya Material Langsung",
            domestic: "430000000",
            foreign: "390000001",
            total: "820000000",
          },
          borneo.komponen_biaya!.goods[1],
        ],
      },
    };
    const workspace = open([hasilEvaluasi({}, [{ ...offers[2], values: misprinted, rank: 1 }])]);
    expect(workspace.vendors[0].form).toEqual({
      withoutComponents: false,
      goods: [
        {
          name: "Biaya Material Langsung",
          domestic: "430000000",
          foreign: "390000001",
          total: "820000001",
        },
        { name: "Biaya Peralatan", domestic: "90000000", foreign: "130000000", total: "220000000" },
      ],
      services: [
        { name: "Biaya Manajemen Proyek", domestic: "60000000", foreign: "0", total: "60000000" },
        {
          name: "Biaya Alat Kerja",
          domestic: "22000000",
          foreign: "118000000",
          total: "140000000",
        },
        { name: "Biaya Konstruksi", domestic: "30000000", foreign: "90000000", total: "120000000" },
      ],
      goodsTotal: { domestic: "520000000", foreign: "520000001", total: "1040000001" },
      servicesTotal: { domestic: "112000000", foreign: "208000000", total: "320000000" },
      combined: { domestic: "632000000", foreign: "728000001", total: "1360000001" },
      knb: "18000000",
      offerTotal: "1378000001",
    });
  });
});

describe("opening What-if", () => {
  const complete = hasilEvaluasi({ id: "complete", createdAt: "2026-11-13T02:00:00.000Z" });
  const partial = hasilEvaluasi(
    {
      id: "partial",
      createdAt: "2026-11-14T02:00:00.000Z",
      status: "PARTIAL",
      excluded: ["PT Borneo Teknik"],
    },
    offers.slice(0, 2),
  );

  it("cannot start from a partial Hasil Evaluasi, even after a complete one", () => {
    expect(whatIf.open([partial, complete], "proc")).toEqual({ status: "partial" });
    expect(whatIf.open([], "proc")).toEqual({ status: "none" });
  });

  it("starts from the latest Hasil Evaluasi HEA of the Pengadaan", () => {
    const newer = hasilEvaluasi({ id: "newer", createdAt: "2026-11-14T03:00:00.000Z" });
    const elsewhere = hasilEvaluasi({
      id: "elsewhere",
      procurementId: "other",
      createdAt: "2026-11-15T00:00:00.000Z",
    });
    expect(open([elsewhere, complete, partial, newer]).titikAwal).toMatchObject({
      id: "newer",
      createdAt: "2026-11-14T03:00:00.000Z",
    });
  });

  it("lists every Pengadaan with whether its Titik Awal can be opened", () => {
    const procurement = (id: string) => ({
      id,
      name: `Pengadaan ${id}`,
      number: id.toUpperCase(),
      functionName: "Maintenance",
      createdAt: "2026-10-01T00:00:00.000Z",
      preferenceRevision: 0,
      preferenceConfirmed: false,
    });
    const snapshots = [
      { ...partial, procurementId: "b" },
      { ...complete, procurementId: "a" },
    ];
    expect(
      whatIf
        .entries([procurement("a"), procurement("b"), procurement("c")], snapshots)
        .map((entry) => [entry.procurement.id, entry.status, entry.titikAwal?.createdAt]),
    ).toEqual([
      ["a", "ready", "2026-11-13T02:00:00.000Z"],
      ["b", "partial", undefined],
      ["c", "none", undefined],
    ]);
  });
});
