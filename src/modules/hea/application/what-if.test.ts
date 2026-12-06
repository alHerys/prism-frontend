// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createHEAUseCases } from "./use-cases";
import { createWhatIf } from "./what-if";
import { compareDecimals } from "../domain/what-if";
import { decimalHEACalculator } from "../infrastructure/decimal-calculator";
import { createSessionScenarios } from "../infrastructure/session-scenarios";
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
    actor: null,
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
      functionName: "Asset Operation Kalimantan",
      category: "Jasa" as const,
      createdAt: "2026-10-01T00:00:00.000Z",
      preferenceRevision: 0,
      preferenceConfirmed: false,
    });
    const snapshots = [
      { ...partial, procurementId: "b" },
      { ...complete, procurementId: "a" },
      // Complete, but without the Form A5 values and preferences it was evaluated with.
      { ...complete, procurementId: "d", inputs: {} },
    ];
    const ids = ["a", "b", "c", "d"];
    expect(
      whatIf
        .entries(ids.map(procurement), snapshots)
        .map((entry) => [entry.procurement.id, entry.status, entry.titikAwal?.createdAt]),
    ).toEqual([
      ["a", "ready", "2026-11-13T02:00:00.000Z"],
      ["b", "partial", undefined],
      ["c", "none", undefined],
      ["d", "none", undefined],
    ]);
    // The list offers exactly what the simulation can open.
    expect(ids.map((id) => whatIf.open(snapshots, id).status)).toEqual([
      "ready",
      "partial",
      "none",
      "none",
    ]);
  });
});

// Simulated HEA strings were checked with Python Decimal (precision 50).
type Column = "domestic" | "foreign" | "total";
const line = (section: "goods" | "services", index: number, column: Column) =>
  ({ kind: "line", section, index, column }) as const;
/** A column of the sub jumlah barang (HPB) or jasa (HPJ). */
const subtotal = (section: "goods" | "services", column: Column) =>
  ({ kind: "subtotal", section, column }) as const;
/** A column of the jumlah barang dan jasa. */
const combined = (column: Column) => ({ kind: "combined", column }) as const;
type Workspace = ReturnType<typeof open>;
type Cell = Parameters<typeof whatIf.edit>[1]["cell"];
function edit(workspace: Workspace, vendorId: string, cell: Cell, text: string) {
  const outcome = whatIf.edit(workspace, { vendorId, cell, text });
  if (!("workspace" in outcome)) throw new Error(`Edit ditolak: ${outcome.error}`);
  return outcome.workspace;
}
const vendor = (workspace: Workspace, id: string) =>
  workspace.vendors.find((item) => item.id === id)!;
const simulated = (workspace: Workspace, id: string) =>
  workspace.results.find((row) => row.vendorId === id)!;

describe("editing the Form A5 table", () => {
  it("moves Biaya Total, the sub jumlah, HPB and the jumlah by a Biaya Dalam Negeri edit, and TKDN with them", () => {
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("goods", 0, "domestic"),
      "390.000.000",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods[0]).toEqual({
      name: "Biaya Material Langsung",
      domestic: "390000000",
      foreign: "390000000",
      total: "780000000",
    });
    expect(borneo.form.goodsTotal).toEqual({
      domestic: "480000000",
      foreign: "520000000",
      total: "1000000000",
    });
    expect(borneo.form.combined).toEqual({
      domestic: "592000000",
      foreign: "728000000",
      total: "1320000000",
    });
    expect(borneo.form.offerTotal).toBe("1338000000");
    // TKDN barang 0,5 + (480 ÷ 1.000 − 520 ÷ 1.040) = 0,48.
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.48", services: "0.35" },
      hea: "1262650680.8224407802643299943643536277201083498464",
      rank: 3,
    });
  });

  it("raises TKDN when Biaya Luar Negeri goes down, and the Vendor overtakes the others", () => {
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("services", 1, "foreign"),
      "78000000",
    );
    expect(vendor(workspace, "borneo").form.services[1]).toEqual({
      name: "Biaya Alat Kerja",
      domestic: "22000000",
      foreign: "78000000",
      total: "100000000",
    });
    expect(vendor(workspace, "borneo").form.servicesTotal).toEqual({
      domestic: "112000000",
      foreign: "168000000",
      total: "280000000",
    });
    // TKDN jasa 0,35 + (112 ÷ 280 − 112 ÷ 320) = 0,4.
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.tied, row.hea])).toEqual([
      ["borneo", 1, false, "1257286520.6592910363513208399187175434635357868593"],
      ["nusa", 2, true, NUSA_HEA],
      ["kembar", 2, true, NUSA_HEA],
    ]);
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.4" },
      heaChange: "-39970199.7327436349230751037687877676998214349066",
      gapToFirst: "0",
    });
  });

  it("changes KNB directly, and HEA by exactly the same amount", () => {
    const workspace = edit(open([hasilEvaluasi()]), "borneo", { kind: "knb" }, "Rp8.000.000");
    expect(vendor(workspace, "borneo").form).toMatchObject({
      knb: "8000000",
      offerTotal: "1368000000",
      combined: { total: "1360000000" },
    });
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.35" },
      hea: "1287256720.3920346712743959436875053111633572217659",
      heaChange: "-10000000",
    });
  });

  it("keeps one new value per cell against the Titik Awal and never changes the Hasil Evaluasi", () => {
    const hasil = hasilEvaluasi();
    const official = structuredClone(hasil);
    let workspace = open([hasil]);
    workspace = edit(workspace, "borneo", { kind: "knb" }, "9000000");
    workspace = edit(workspace, "borneo", line("goods", 1, "foreign"), "100000000");
    workspace = edit(workspace, "borneo", { kind: "knb" }, "8000000");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: line("goods", 1, "foreign"), value: "100000000" },
      { vendorId: "borneo", cell: { kind: "knb" }, value: "8000000" },
    ]);
    expect(vendor(workspace, "borneo").typed).toEqual(["line:goods:1:foreign", "knb"]);
    expect(vendor(workspace, "borneo").titikAwalForm).toEqual(open([hasil]).vendors[2].form);
    expect(workspace.titikAwal.results).toEqual(open([hasil]).titikAwal.results);
    expect(hasil).toEqual(official);
  });
});

describe("changing a figure that has parts", () => {
  it("splits a Komponen Biaya's Biaya Total over its two parts, keeping that line's TKDN", () => {
    // −5%: 430 and 390 become 408,5 and 370,5 (×Rp1.000.000).
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("goods", 0, "total"),
      "779000000",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods[0]).toEqual({
      name: "Biaya Material Langsung",
      domestic: "408500000",
      foreign: "370500000",
      total: "779000000",
    });
    expect(borneo.form.goodsTotal).toEqual({
      domestic: "498500000",
      foreign: "500500000",
      total: "999000000",
    });
    expect(borneo.form.combined).toEqual({
      domestic: "610500000",
      foreign: "708500000",
      total: "1319000000",
    });
    expect(borneo.form.offerTotal).toBe("1337000000");
    expect(borneo.typed).toEqual(["line:goods:0:total"]);
    // TKDN barang 0,5 + (498,5 ÷ 999 − 520 ÷ 1.040).
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.498998998998998998998998998998998998998998998999", services: "0.35" },
      hea: "1259247003.532422338562105626923079868000163685378",
    });
  });

  it("rounds each share down to whole rupiah and gives what is left to the largest part", () => {
    // 430.000.000,52… and 390.000.000,47… round down to 430.000.000 and 390.000.000; the Rp1 left
    // goes to Biaya Dalam Negeri, the larger part.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("goods", 0, "total"),
      "820000001",
    );
    expect(vendor(workspace, "borneo").form.goods[0]).toMatchObject({
      domestic: "430000001",
      foreign: "390000000",
      total: "820000001",
    });
  });

  it("gives what is left to the first part when two parts are equally large", () => {
    // Biaya Peralatan of Kembar is 100.000.000 + 100.000.000; both shares are 100.000.000,5.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "kembar",
      line("goods", 1, "total"),
      "200000001",
    );
    expect(vendor(workspace, "kembar").form.goods[1]).toMatchObject({
      domestic: "100000001",
      foreign: "100000000",
      total: "200000001",
    });
  });

  it("leaves a zero part at zero", () => {
    // Biaya Manajemen Proyek of Borneo has no Biaya Luar Negeri.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("services", 0, "total"),
      "66000000",
    );
    expect(vendor(workspace, "borneo").form.services[0]).toEqual({
      name: "Biaya Manajemen Proyek",
      domestic: "66000000",
      foreign: "0",
      total: "66000000",
    });
  });

  it("moves every Biaya Dalam Negeri barang along with their sub jumlah", () => {
    // −5%: 430 and 90 become 408,5 and 85,5 (×Rp1.000.000).
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      subtotal("goods", "domestic"),
      "494000000",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => [item.domestic, item.foreign, item.total])).toEqual([
      ["408500000", "390000000", "798500000"],
      ["85500000", "130000000", "215500000"],
    ]);
    expect(borneo.form.goodsTotal).toEqual({
      domestic: "494000000",
      foreign: "520000000",
      total: "1014000000",
    });
    expect(borneo.form.combined).toEqual({
      domestic: "606000000",
      foreign: "728000000",
      total: "1334000000",
    });
    expect(borneo.typed).toEqual(["subtotal:goods:domestic"]);
    // TKDN barang 0,5 + (494 ÷ 1.014 − 520 ÷ 1.040).
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.48717948717948717948717948717948717948717948717949", services: "0.35" },
      hea: "1274761096.486058177150865060966825141120846594109",
    });
  });

  it("moves every Biaya Luar Negeri jasa along with their sub jumlah, except the empty one", () => {
    // 208 → 200 (×Rp1.000.000) over 0, 118 and 90: 113.461.538,46… and 86.538.461,53… round down,
    // and the Rp1 left goes to Biaya Alat Kerja, the largest part.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      subtotal("services", "foreign"),
      "200000000",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.services.map((item) => item.foreign)).toEqual([
      "0",
      "113461539",
      "86538461",
    ]);
    expect(borneo.form.servicesTotal).toEqual({
      domestic: "112000000",
      foreign: "200000000",
      total: "312000000",
    });
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.35897435897435897435897435897435897435897435897436" },
      hea: "1289262085.1842174026652730598379932061667102168801",
    });
  });

  it("splits a change of HPB down to every Komponen Biaya barang, so TKDN barang stays", () => {
    // −5%: 520 and 520 become 494 and 494, then each column follows its lines (×Rp1.000.000).
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      subtotal("goods", "total"),
      "988000000",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => [item.domestic, item.foreign, item.total])).toEqual([
      ["408500000", "370500000", "779000000"],
      ["85500000", "123500000", "209000000"],
    ]);
    expect(borneo.form.goodsTotal).toEqual({
      domestic: "494000000",
      foreign: "494000000",
      total: "988000000",
    });
    expect(borneo.form.services).toEqual(open([hasilEvaluasi()]).vendors[2].form.services);
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.35" },
      hea: "1248884627.3687788573209075715944820553494037333938",
    });
  });

  it("splits a change of HPJ down to every Komponen Biaya jasa, so TKDN jasa stays", () => {
    // −5%: 112 and 208 become 106,4 and 197,6, then each line (×Rp1.000.000).
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      subtotal("services", "total"),
      "304000000",
    );
    expect(
      vendor(workspace, "borneo").form.services.map((item) => [item.domestic, item.foreign]),
    ).toEqual([
      ["57000000", "0"],
      ["20900000", "112100000"],
      ["28500000", "85500000"],
    ]);
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.35" },
      hea: "1281665977.3956887516641645185961533014191428490497",
    });
  });

  it("splits a change of the jumlah Biaya Luar Negeri over barang and jasa", () => {
    // ×0,75: 520 → 390 and 208 → 156, then each line (×Rp1.000.000).
    const workspace = edit(open([hasilEvaluasi()]), "borneo", combined("foreign"), "546000000");
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => item.foreign)).toEqual(["292500000", "97500000"]);
    expect(borneo.form.services.map((item) => item.foreign)).toEqual(["0", "88500000", "67500000"]);
    // TKDN barang 0,5 + (520 ÷ 910 − 0,5) and jasa 0,35 + (112 ÷ 268 − 112 ÷ 320).
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: {
        goods: "0.57142857142857142857142857142857142857142857142857",
        services: "0.41791044776119402985074626865671641791044776119403",
      },
      hea: "1116013176.9365526696625790235356843628608424099322",
    });
  });

  it("shifts TKDN only by the rupiah left over from rounding", () => {
    // HPB + Rp1: both columns get 520.000.000,5, so Biaya Dalam Negeri, the first, takes the Rp1,
    // and in that column Biaya Material Langsung, the larger line.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      subtotal("goods", "total"),
      "1040000001",
    );
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => [item.domestic, item.foreign])).toEqual([
      ["430000001", "390000000"],
      ["90000000", "130000000"],
    ]);
    // 520.000.001 ÷ 1.040.000.001.
    expect(simulated(workspace, "borneo").tkdn.goods).toBe(
      "0.500000000480769230306952663166391670032315701892",
    );
  });

  it("splits a change of the jumlah barang dan jasa over HPB and HPJ, down to the whole table", () => {
    // −5%: HPB 1.040 → 988 and HPJ 320 → 304, then every Biaya Dalam Negeri and Biaya Luar Negeri
    // (×Rp1.000.000). TKDN barang and jasa stay, and KNB is left alone.
    const workspace = edit(open([hasilEvaluasi()]), "borneo", combined("total"), "1292000000");
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => [item.domestic, item.foreign])).toEqual([
      ["408500000", "370500000"],
      ["85500000", "123500000"],
    ]);
    expect(borneo.form.services.map((item) => [item.domestic, item.foreign])).toEqual([
      ["57000000", "0"],
      ["20900000", "112100000"],
      ["28500000", "85500000"],
    ]);
    expect(borneo.form.combined).toEqual({
      domestic: "600400000",
      foreign: "691600000",
      total: "1292000000",
    });
    expect(borneo.form).toMatchObject({ knb: "18000000", offerTotal: "1310000000" });
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.35" },
      hea: "1233293884.3724329377106761465031300456051893606776",
    });
  });

  it("splits a change of the jumlah Biaya Dalam Negeri over barang and jasa", () => {
    // ×0,75: 520 → 390 and 112 → 84, then each line (×Rp1.000.000). TKDN jasa falls under 30%.
    const workspace = edit(open([hasilEvaluasi()]), "borneo", combined("domestic"), "474000000");
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => item.domestic)).toEqual(["322500000", "67500000"]);
    expect(borneo.form.services.map((item) => item.domestic)).toEqual([
      "45000000",
      "16500000",
      "22500000",
    ]);
    expect(borneo.form.combined).toEqual({
      domestic: "474000000",
      foreign: "728000000",
      total: "1202000000",
    });
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: {
        goods: "0.42857142857142857142857142857142857142857142857143",
        services: "0.28767123287671232876712328767123287671232876712329",
      },
      preference: { goods: true, services: false },
      hea: "1165033557.0469798657718120805369127516778523489933",
    });
  });

  it("splits over the parts as the earlier edits left them", () => {
    let workspace = open([hasilEvaluasi()]);
    workspace = edit(workspace, "borneo", line("goods", 0, "domestic"), "330000000");
    // Sub jumlah Biaya Dalam Negeri barang is now 330 + 90 = 420; halving it halves both.
    workspace = edit(workspace, "borneo", subtotal("goods", "domestic"), "210000000");
    const borneo = vendor(workspace, "borneo");
    expect(borneo.form.goods.map((item) => item.domestic)).toEqual(["165000000", "45000000"]);
    expect(borneo.typed).toEqual(["line:goods:0:domestic", "subtotal:goods:domestic"]);
  });

  it("replaces an earlier value of the same figure instead of adding to it", () => {
    let workspace = open([hasilEvaluasi()]);
    workspace = edit(workspace, "borneo", combined("total"), "1292000000");
    workspace = edit(workspace, "borneo", combined("total"), "1360000000");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: combined("total"), value: "1360000000" },
    ]);
    expect(vendor(workspace, "borneo").form).toEqual(vendor(workspace, "borneo").titikAwalForm);
    expect(simulated(workspace, "borneo").hea).toBe(BORNEO_HEA);
  });

  it("locks a figure whose parts are all zero, while its parts can still be typed in", () => {
    let workspace = open([hasilEvaluasi()]);
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "0");
    workspace = edit(workspace, "borneo", line("services", 2, "foreign"), "0");
    // Biaya Luar Negeri jasa is now 0 + 0 + 0.
    expect(vendor(workspace, "borneo").locked).toEqual(["subtotal:services:foreign"]);
    expect(() =>
      whatIf.edit(workspace, {
        vendorId: "borneo",
        cell: subtotal("services", "foreign"),
        text: "10000000",
      }),
    ).toThrow("Sel ini tidak dapat diubah.");
    workspace = edit(workspace, "borneo", line("services", 0, "foreign"), "5000000");
    expect(vendor(workspace, "borneo").locked).toEqual([]);
    workspace = edit(workspace, "borneo", subtotal("services", "foreign"), "10000000");
    expect(vendor(workspace, "borneo").form.services.map((item) => item.foreign)).toEqual([
      "10000000",
      "0",
      "0",
    ]);
  });

  it("keeps a figure the Evaluator set to zero open, so it can be typed again", () => {
    let workspace = edit(open([hasilEvaluasi()]), "borneo", subtotal("services", "foreign"), "0");
    expect(vendor(workspace, "borneo").form.services.map((item) => item.foreign)).toEqual([
      "0",
      "0",
      "0",
    ]);
    expect(vendor(workspace, "borneo").locked).toEqual([]);
    workspace = edit(workspace, "borneo", subtotal("services", "foreign"), "208000000");
    expect(vendor(workspace, "borneo").form).toEqual(vendor(workspace, "borneo").titikAwalForm);
  });

  it("locks nothing at the Titik Awal when every figure has a part above zero", () => {
    expect(open([hasilEvaluasi()]).vendors.map((item) => item.locked)).toEqual([[], [], []]);
  });

  it("changes a Vendor without Komponen Biaya at the HPB and HPJ level, still marked", () => {
    // Nusa has no table: HPB 1.000 = 400 + 600 and HPJ 300 = 90 + 210 from TKDN (×Rp1.000.000).
    // −5% on the jumlah: HPB 950 = 380 + 570 and HPJ 285 = 85,5 + 199,5.
    const workspace = edit(open([hasilEvaluasi()]), "nusa", combined("total"), "1235000000");
    expect(vendor(workspace, "nusa").form).toEqual({
      withoutComponents: true,
      goods: [],
      services: [],
      goodsTotal: { domestic: "380000000", foreign: "570000000", total: "950000000" },
      servicesTotal: { domestic: "85500000", foreign: "199500000", total: "285000000" },
      combined: { domestic: "465500000", foreign: "769500000", total: "1235000000" },
      knb: "25000000",
      offerTotal: "1260000000",
    });
    expect(simulated(workspace, "nusa")).toMatchObject({
      tkdn: { goods: "0.4", services: "0.3" },
      hea: "1199955021.4513078378004336393412372560778705540434",
    });
  });

  it("types Biaya Dalam Negeri of HPB directly for a Vendor without Komponen Biaya", () => {
    const workspace = edit(
      open([hasilEvaluasi()]),
      "nusa",
      subtotal("goods", "domestic"),
      "300000000",
    );
    expect(vendor(workspace, "nusa").form.goodsTotal).toEqual({
      domestic: "300000000",
      foreign: "600000000",
      total: "900000000",
    });
    // TKDN barang 0,4 + (300 ÷ 900 − 400 ÷ 1.000).
    expect(simulated(workspace, "nusa")).toMatchObject({
      tkdn: { goods: "0.33333333333333333333333333333333333333333333333333", services: "0.3" },
      hea: "1175541390.1501921061823262312259867272092210967517",
    });
    expect(() =>
      whatIf.edit(workspace, { vendorId: "nusa", cell: line("goods", 0, "total"), text: "1" }),
    ).toThrow("Sel ini tidak dapat diubah.");
  });

  it("splits HPB of a Vendor without Komponen Biaya over its two parts, so TKDN stays", () => {
    // 400 + 600 = 1.000 → 380 + 570 = 950 (×Rp1.000.000).
    const workspace = edit(
      open([hasilEvaluasi()]),
      "nusa",
      subtotal("goods", "total"),
      "950000000",
    );
    expect(vendor(workspace, "nusa").form.goodsTotal).toEqual({
      domestic: "380000000",
      foreign: "570000000",
      total: "950000000",
    });
    expect(simulated(workspace, "nusa").tkdn).toEqual({ goods: "0.4", services: "0.3" });
  });

  it("ignores an edit of a cell the Vendor's table does not have", () => {
    const workspace = open([hasilEvaluasi()]);
    const simulation = whatIf.simulate(workspace, [
      { vendorId: "nusa", cell: line("goods", 0, "domestic"), value: "1" },
      { vendorId: "borneo", cell: line("services", 7, "foreign"), value: "1" },
    ]);
    expect(simulation.vendors.map((item) => item.form)).toEqual(
      workspace.vendors.map((item) => item.form),
    );
  });

  it("refuses a negative amount for a figure that has parts", () => {
    const workspace = open([hasilEvaluasi()]);
    expect(
      whatIf.edit(workspace, { vendorId: "borneo", cell: subtotal("goods", "total"), text: "-1" }),
    ).toEqual({ error: "Tidak boleh negatif" });
  });
});

describe("TKDN crossing the threshold", () => {
  it("loses Preferensi jasa when Biaya Dalam Negeri drops below the threshold, so HEA rises", () => {
    // Kembar sits exactly on the 30% threshold: 90 ÷ 300. A Rp1.000.000 cut leaves 89 ÷ 299.
    const workspace = edit(
      open([hasilEvaluasi()]),
      "kembar",
      line("services", 0, "domestic"),
      "29000000",
    );
    expect(simulated(workspace, "kembar")).toMatchObject({
      tkdn: { goods: "0.4", services: "0.29765886287625418060200668896321070234113712374582" },
      preference: { goods: true, services: false },
      hea: "1267396226.4150943396226415094339622641509433962264",
      rank: 2,
      tied: false,
    });
    expect(workspace.titikAwal.results[1].preference).toEqual({ goods: true, services: true });
    expect(workspace.results.map((row) => [row.vendorId, row.rank])).toEqual([
      ["nusa", 1],
      ["kembar", 2],
      ["borneo", 3],
    ]);
  });

  it("gains Preferensi jasa when Biaya Luar Negeri drops and TKDN reaches the threshold", () => {
    const ambang: Offer = {
      vendorId: "ambang",
      vendorName: "PT Ambang Jasa",
      values: {
        hpb: "1000000000",
        hpj: "200000000",
        knb: "10000000",
        tkdn_barang: "0.3",
        tkdn_jasa: "0.28",
        komponen_biaya: {
          goods: [
            {
              name: "Biaya Material Langsung",
              domestic: "300000000",
              foreign: "700000000",
              total: "1000000000",
            },
          ],
          services: [
            {
              name: "Biaya Konstruksi",
              domestic: "56000000",
              foreign: "144000000",
              total: "200000000",
            },
          ],
          printed: {
            goods: { domestic: "300000000", foreign: "700000000", total: "1000000000" },
            services: { domestic: "56000000", foreign: "144000000", total: "200000000" },
            combined: { domestic: "356000000", foreign: "844000000", total: "1200000000" },
            offerTotal: "1210000000",
          },
        },
      },
      hea: "1166937799.0430622009569377990430622009569377990431",
      rank: 1,
    };
    const workspace = edit(
      open([hasilEvaluasi({}, [ambang])]),
      "ambang",
      line("services", 0, "foreign"),
      "84000000",
    );
    expect(workspace.titikAwal.results[0].preference).toEqual({ goods: true, services: false });
    // TKDN jasa 0,28 + (56 ÷ 140 − 56 ÷ 200) = 0,4.
    expect(simulated(workspace, "ambang")).toMatchObject({
      tkdn: { goods: "0.3", services: "0.4" },
      preference: { goods: true, services: true },
      hea: "1102860129.1401495795977144980721884145491708087518",
    });
  });
});

describe("TKDN beyond 0–100%", () => {
  it("follows the formula when the printed TKDN differs from the table", () => {
    // Printed TKDN barang 60% against a table ratio of 520 ÷ 1.040 = 50%.
    const misprinted: Offer = {
      ...offers[2],
      values: { ...borneo, tkdn_barang: "0.6" },
      hea: "1283943300.2938908692688486853132787269943791974433",
      rank: 1,
    };
    let workspace = open([hasilEvaluasi({}, [misprinted])]);
    workspace = edit(workspace, "borneo", line("goods", 0, "foreign"), "0");
    workspace = edit(workspace, "borneo", line("goods", 1, "foreign"), "0");
    // 0,6 + (520 ÷ 520 − 520 ÷ 1.040) = 1,1.
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "1.1", services: "0.35" },
      preference: { goods: true, services: true },
      hea: "776166791.25739049520892034732060242664394410668452",
    });
  });
});

describe("ranking the simulation", () => {
  it("marks identical simulated HEA as Seri, without a tie-breaker", () => {
    // Rp1.000.000 moves from one Biaya Dalam Negeri to another: HPB and TKDN stay the same.
    let workspace = edit(
      open([hasilEvaluasi()]),
      "kembar",
      line("goods", 0, "domestic"),
      "299000000",
    );
    expect(simulated(workspace, "kembar").tied).toBe(false);
    workspace = edit(workspace, "kembar", line("goods", 1, "domestic"), "101000000");
    expect(vendor(workspace, "kembar").form.goods.map((item) => item.total)).toEqual([
      "799000000",
      "201000000",
    ]);
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.tied, row.hea])).toEqual([
      ["nusa", 1, true, NUSA_HEA],
      ["kembar", 1, true, NUSA_HEA],
      ["borneo", 3, false, BORNEO_HEA],
    ]);
  });

  it("simulates several Vendors at once", () => {
    let workspace = open([hasilEvaluasi()]);
    workspace = edit(workspace, "kembar", line("services", 0, "domestic"), "29000000");
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "78000000");
    workspace = edit(workspace, "borneo", line("goods", 0, "domestic"), "390000000");
    expect(workspace.vendors.map((item) => [item.id, item.typed.length])).toEqual([
      ["nusa", 0],
      ["kembar", 1],
      ["borneo", 2],
    ]);
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.hea])).toEqual([
      ["borneo", 1, "1222680481.0896971453412548905955658600202869149399"],
      ["nusa", 2, NUSA_HEA],
      ["kembar", 3, "1267396226.4150943396226415094339622641509433962264"],
    ]);
  });
});

describe("refused amounts", () => {
  it("refuses a negative amount and leaves the simulation as it was", () => {
    const workspace = open([hasilEvaluasi()]);
    for (const text of ["-5", "\u22125.000", "Rp-5"])
      expect(whatIf.edit(workspace, { vendorId: "borneo", cell: { kind: "knb" }, text })).toEqual({
        error: "Tidak boleh negatif",
      });
    expect(workspace.edits).toEqual([]);
    expect(workspace.results.map((row) => row.hea)).toEqual([NUSA_HEA, NUSA_HEA, BORNEO_HEA]);
  });

  it("takes whole rupiah only", () => {
    const workspace = open([hasilEvaluasi()]);
    for (const text of ["12,5", "abc", ""])
      expect(
        whatIf.edit(workspace, { vendorId: "borneo", cell: line("goods", 0, "foreign"), text }),
      ).toEqual({ error: "Masukkan angka rupiah" });
  });
});

describe("changing a cell by percent", () => {
  function percent(workspace: Workspace, vendorId: string, cell: Cell, text: string) {
    const outcome = whatIf.edit(workspace, { vendorId, cell, percent: text });
    if (!("workspace" in outcome)) throw new Error(`Persen ditolak: ${outcome.error}`);
    return outcome.workspace;
  }

  it("takes the percent of the cell's Titik Awal value, not of its current value", () => {
    let workspace = edit(open([hasilEvaluasi()]), "borneo", { kind: "knb" }, "8000000");
    workspace = percent(workspace, "borneo", { kind: "knb" }, "+5");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: { kind: "knb" }, value: "18900000" },
    ]);
    expect(vendor(workspace, "borneo").form.knb).toBe("18900000");
  });

  it("rounds the new value to the nearest whole rupiah, an exact half up", () => {
    // An invented KNB of Rp1.000.001: down 7,5% is 925.000,925 and down 50% is 500.000,5.
    const ganjil = offers.map((offer) =>
      offer.vendorId === "borneo" ? { ...offer, values: { ...borneo, knb: "1000001" } } : offer,
    );
    const workspace = open([hasilEvaluasi({}, ganjil)]);
    const knb = (text: string) =>
      vendor(percent(workspace, "borneo", { kind: "knb" }, text), "borneo").form.knb;
    expect(knb("-7,5")).toBe("925001");
    expect(knb("-50")).toBe("500001");
    expect(knb("-0,00005")).toBe("1000000");
    expect(knb("-0,00004")).toBe("1000001");
  });

  it("reads a typed percent with a comma or a dot, either minus sign, a plus sign or a % sign", () => {
    const workspace = open([hasilEvaluasi()]);
    // Biaya Peralatan barang, Biaya Dalam Negeri: Rp90.000.000 at the Titik Awal.
    const cell = line("goods", 1, "domestic");
    const value = (text: string) =>
      vendor(percent(workspace, "borneo", cell, text), "borneo").form.goods[1].domestic;
    expect(value("-7,5")).toBe("83250000");
    expect(value("\u22127.5")).toBe("83250000");
    expect(value(" 7,5% ")).toBe("96750000");
    expect(value("+5")).toBe("94500000");
    expect(value("0")).toBe("90000000");
  });

  it("turns a slider position into rupiah of the Titik Awal value, split like a typed amount", () => {
    let workspace = edit(open([hasilEvaluasi()]), "borneo", combined("total"), "1300000000");
    workspace = percent(workspace, "borneo", combined("total"), "-5");
    // 5% below the Titik Awal Rp1.360.000.000, the same as typing Rp1.292.000.000.
    expect(workspace).toEqual(
      edit(open([hasilEvaluasi()]), "borneo", combined("total"), "1292000000"),
    );
  });

  it("refuses a percent that is not a number and leaves the simulation as it was", () => {
    const workspace = edit(open([hasilEvaluasi()]), "borneo", { kind: "knb" }, "8000000");
    for (const text of ["abc", "7,5,0", "1e3", "5 persen", "--5", "", "-"])
      expect(
        whatIf.edit(workspace, { vendorId: "borneo", cell: { kind: "knb" }, percent: text }),
      ).toEqual({
        error: "Persen tidak valid",
      });
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: { kind: "knb" }, value: "8000000" },
    ]);
  });

  it("refuses a percent below −100%, which would make the amount negative", () => {
    const workspace = open([hasilEvaluasi()]);
    for (const text of ["-100,5", "\u2212150", "-100.0001"])
      expect(
        whatIf.edit(workspace, { vendorId: "borneo", cell: { kind: "knb" }, percent: text }),
      ).toEqual({
        error: "Tidak boleh negatif",
      });
    expect(vendor(percent(workspace, "borneo", { kind: "knb" }, "-100"), "borneo").form.knb).toBe(
      "0",
    );
  });
});

describe("reset to the Titik Awal", () => {
  function editedTwice() {
    let workspace = open([hasilEvaluasi()]);
    workspace = edit(workspace, "kembar", line("services", 0, "domestic"), "29000000");
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "78000000");
    return edit(workspace, "borneo", { kind: "knb" }, "8000000");
  }

  it("resets one cell and keeps every other edit", () => {
    const workspace = whatIf.resetCell(editedTwice(), "borneo", line("services", 1, "foreign"));
    expect(workspace.edits).toEqual([
      { vendorId: "kembar", cell: line("services", 0, "domestic"), value: "29000000" },
      { vendorId: "borneo", cell: { kind: "knb" }, value: "8000000" },
    ]);
    expect(vendor(workspace, "borneo").form.services[1].foreign).toBe("118000000");
    expect(simulated(workspace, "borneo").hea).toBe(
      "1287256720.3920346712743959436875053111633572217659",
    );
  });

  it("resets one Vendor and keeps the other Vendors' edits", () => {
    const workspace = whatIf.resetVendor(editedTwice(), "borneo");
    expect(workspace.edits.map((item) => item.vendorId)).toEqual(["kembar"]);
    expect(vendor(workspace, "borneo").form).toEqual(vendor(workspace, "borneo").titikAwalForm);
    expect(simulated(workspace, "borneo").hea).toBe(BORNEO_HEA);
    expect(simulated(workspace, "kembar").preference.services).toBe(false);
  });

  it("resets the whole simulation to the Hasil Evaluasi", () => {
    const workspace = whatIf.resetAll(editedTwice());
    expect(workspace).toEqual(open([hasilEvaluasi()]));
  });
});

// Harga Target figures were checked with Python Decimal (precision 50) and exact fractions.
const CAKRA_HEA = "1414428453.9473684210526315789473684210526315789474";
const cakra: A5Values = {
  hpb: "1100000000",
  hpj: "350000000",
  knb: "20000000",
  tkdn_barang: "0.3",
  tkdn_jasa: "0.32",
  komponen_biaya: {
    goods: [
      {
        name: "Biaya Material Langsung",
        domestic: "280000000",
        foreign: "620000000",
        total: "900000000",
      },
      { name: "Biaya Peralatan", domestic: "50000000", foreign: "150000000", total: "200000000" },
    ],
    services: [
      {
        name: "Biaya Manajemen Proyek",
        domestic: "40000000",
        foreign: "10000000",
        total: "50000000",
      },
      { name: "Biaya Konstruksi", domestic: "72000000", foreign: "228000000", total: "300000000" },
    ],
    printed: {
      goods: { domestic: "330000000", foreign: "770000000", total: "1100000000" },
      services: { domestic: "112000000", foreign: "238000000", total: "350000000" },
      combined: { domestic: "442000000", foreign: "1008000000", total: "1450000000" },
      offerTotal: "1470000000",
    },
  },
};
/** Three Vendors, no Seri: Nusa 1, Borneo 2, Cakra 3. */
const ranked: Offer[] = [
  offers[0],
  { ...offers[2], rank: 2 },
  { vendorId: "cakra", vendorName: "PT Cakra Energi", values: cakra, hea: CAKRA_HEA, rank: 3 },
];

describe("Harga Target", () => {
  it("lowers every cost just enough to put the Vendor at peringkat 1", () => {
    const workspace = open([hasilEvaluasi({}, ranked)]);
    expect(whatIf.target(workspace, "borneo", 1)).toEqual({
      status: "reachable",
      costs: "down",
      change: "0.02772075409440715825021562870217411412124077070147",
      total: "1322299774",
      offerTotal: { now: "1378000000", target: "1340299774" },
      offerChange: "-0.02735865457184325108853410740203193033381712626996",
    });
  });

  it("aims at the Vendor now holding a middle rank when moving up to it", () => {
    const workspace = open([hasilEvaluasi({}, ranked)]);
    expect(whatIf.target(workspace, "cakra", 2)).toEqual({
      status: "reachable",
      costs: "down",
      change: "0.08402850158689913142961122446059331610784083646602",
      total: "1328158672",
      offerTotal: { now: "1470000000", target: "1348158672" },
      offerChange: "-0.08288525714285714285714285714285714285714285714286",
    });
    expect(whatIf.target(workspace, "cakra", 1)).toMatchObject({
      costs: "down",
      total: "1291283461",
      change: "0.1094596815583197744875458557424054919102547384147",
    });
  });

  it("raises every cost just over the Vendor one place above when moving down", () => {
    const workspace = open([hasilEvaluasi({}, ranked)]);
    expect(whatIf.target(workspace, "nusa", 2)).toEqual({
      status: "reachable",
      costs: "up",
      change: "-0.02867247026997894700541144615121419731772079433867",
      total: "1337274212",
      offerTotal: { now: "1325000000", target: "1362274212" },
      offerChange: "0.02813148075471698113207547169811320754716981132075",
    });
    expect(whatIf.target(workspace, "nusa", 3)).toMatchObject({ costs: "up", total: "1460433897" });
    expect(whatIf.target(workspace, "borneo", 3)).toMatchObject({
      costs: "up",
      total: "1484567302",
    });
  });

  it("has nothing to change when the Vendor already holds that rank alone", () => {
    const workspace = open([hasilEvaluasi({}, ranked)]);
    expect(whatIf.target(workspace, "nusa", 1)).toEqual({ status: "held" });
    expect(whatIf.target(workspace, "cakra", 3)).toEqual({ status: "held" });
  });

  it("separates a Vendor from its Seri at the same rank", () => {
    // Nusa and Kembar share peringkat 1 with the same HEA, so keep is exactly 1. The box shows
    // the jumlah Terapkan will type, after the Rp1 steps (see "keeps moving by Rp1" below).
    const workspace = open([hasilEvaluasi()]);
    expect(whatIf.target(workspace, "nusa", 1)).toEqual({
      status: "reachable",
      costs: "down",
      change: "0",
      total: "1299999960",
      offerTotal: { now: "1325000000", target: "1324999960" },
      offerChange: "-0.00000003018867924528301886792452830188679245283019",
    });
  });

  it("cannot be reached when KNB alone is above the reference HEA", () => {
    const workspace = edit(
      open([hasilEvaluasi({}, ranked)]),
      "cakra",
      { kind: "knb" },
      "1270000000",
    );
    expect(whatIf.target(workspace, "cakra", 1)).toEqual({ status: "unreachable", reason: "knb" });
    expect(whatIf.target(workspace, "cakra", 2)).toMatchObject({
      status: "reachable",
      total: "28342970",
    });
  });

  it("cannot be reached when the Vendors around that rank are Seri, leaving no gap", () => {
    // Nusa and Kembar are Seri at peringkat 1, so nobody can be alone at peringkat 2.
    const workspace = open([hasilEvaluasi()]);
    expect(whatIf.target(workspace, "borneo", 2)).toEqual({
      status: "unreachable",
      reason: "tied",
    });
    expect(whatIf.target(workspace, "borneo", 1)).toMatchObject({ status: "reachable" });
  });

  it("cannot be reached when no whole-rupiah jumlah within Rp200 puts the Vendor at that rank", () => {
    // Kalimantan has Borneo's figures but Rp1 of Biaya Material Langsung moved from Dalam Negeri to
    // Luar Negeri, so its HEA is a fraction of a rupiah above Borneo's. Each rupiah of Cakra's
    // jumlah moves its HEA by almost a rupiah, so none lands between the two.
    const four: Offer[] = [
      ...ranked.slice(0, 2),
      { ...ranked[1], vendorId: "kalimantan", vendorName: "PT Kalimantan Teknik" },
      { ...ranked[2], rank: 4 },
    ];
    let workspace = open([hasilEvaluasi({}, four)]);
    workspace = edit(workspace, "kalimantan", line("goods", 0, "domestic"), "429999999");
    workspace = edit(workspace, "kalimantan", line("goods", 0, "foreign"), "390000001");
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.tied])).toEqual([
      ["nusa", 1, false],
      ["borneo", 2, false],
      ["kalimantan", 3, false],
      ["cakra", 4, false],
    ]);
    expect(compareDecimals(simulated(workspace, "kalimantan").heaChange, "1")).toBe(-1);
    expect(whatIf.target(workspace, "cakra", 3)).toEqual({
      status: "unreachable",
      reason: "rounding",
    });
    expect(whatIf.applyTarget(workspace, "cakra", 3)).toBeUndefined();
    expect(whatIf.target(workspace, "cakra", 2)).toMatchObject({ status: "reachable" });
  });

  it("cannot be reached when every cost is zero, since no percentage moves them", () => {
    const workspace = edit(open([hasilEvaluasi({}, ranked)]), "nusa", combined("total"), "0");
    expect(simulated(workspace, "nusa").rank).toBe(1);
    expect(whatIf.target(workspace, "nusa", 2)).toEqual({ status: "unreachable", reason: "zero" });
  });

  it("follows the simulation: another Vendor's change, then the Vendor's own rank", () => {
    let workspace = open([hasilEvaluasi({}, ranked)]);
    expect(whatIf.target(workspace, "borneo", 1)).toMatchObject({ total: "1322299774" });
    // Nusa's HEA drops by Rp10.000.000, so Borneo must go lower.
    workspace = edit(workspace, "nusa", { kind: "knb" }, "15000000");
    expect(whatIf.target(workspace, "borneo", 1)).toMatchObject({
      total: "1311668601",
      change: "0.03553779334899512678985992828411983792199185126549",
    });
    // Borneo's own cut moves it to peringkat 1, and Nusa now has a target there.
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "40000000");
    expect(simulated(workspace, "borneo").rank).toBe(1);
    expect(whatIf.target(workspace, "borneo", 1)).toEqual({ status: "held" });
    expect(whatIf.target(workspace, "nusa", 1)).toMatchObject({
      status: "reachable",
      costs: "down",
    });
  });
});

describe("Terapkan Harga Target", () => {
  function apply(workspace: Workspace, vendorId: string, rank: number) {
    const outcome = whatIf.applyTarget(workspace, vendorId, rank);
    if (!outcome) throw new Error("Harga Target tidak diterapkan");
    return outcome.workspace;
  }

  it("changes the Biaya Total jumlah barang dan jasa to the Harga Target, so the Vendor is peringkat 1", () => {
    const workspace = apply(open([hasilEvaluasi({}, ranked)]), "borneo", 1);
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: combined("total"), value: "1322299774" },
    ]);
    expect(vendor(workspace, "borneo").form).toMatchObject({
      combined: { total: "1322299774" },
      knb: "18000000",
      offerTotal: "1340299774",
    });
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.tied])).toEqual([
      ["borneo", 1, false],
      ["nusa", 2, false],
      ["cakra", 3, false],
    ]);
  });

  it("moves the Harga Target by Rp1 until the Vendor holds the rank without Seri", () => {
    // Kalimantan has Borneo's figures, so both share peringkat 2 and the Harga Target is the same
    // jumlah. One rupiah less puts Kalimantan alone at peringkat 2.
    const twins: Offer[] = [
      ...ranked.slice(0, 2),
      { ...ranked[1], vendorId: "kalimantan", vendorName: "PT Kalimantan Teknik" },
    ];
    const start = open([hasilEvaluasi({}, twins)]);
    expect(whatIf.target(start, "kalimantan", 2)).toMatchObject({
      total: "1359999999",
      offerTotal: { now: "1378000000", target: "1377999999" },
      offerChange: "-0.0000000007256894049346879535558780841799709724238",
    });
    const workspace = apply(start, "kalimantan", 2);
    expect(workspace.edits).toEqual([
      { vendorId: "kalimantan", cell: combined("total"), value: "1359999999" },
    ]);
    expect(workspace.results.map((row) => [row.vendorId, row.rank, row.tied])).toEqual([
      ["nusa", 1, false],
      ["kalimantan", 2, false],
      ["borneo", 3, false],
    ]);
  });

  it("keeps moving by Rp1 while rounding in the split drops TKDN below the threshold", () => {
    // Nusa's TKDN jasa is exactly 30%. From Rp1.299.999.999 to Rp1.299.999.961 its HPJ is not a
    // multiple of Rp10, so Biaya Dalam Negeri jasa rounds down, TKDN jasa falls under 30% and
    // Preferensi jasa is lost. At Rp1.299.999.960, HPJ is Rp299.999.990 and TKDN jasa stays 30%.
    const workspace = apply(open([hasilEvaluasi()]), "nusa", 1);
    expect(workspace.edits).toEqual([
      { vendorId: "nusa", cell: combined("total"), value: "1299999960" },
    ]);
    expect(vendor(workspace, "nusa").form.servicesTotal).toEqual({
      domestic: "89999997",
      foreign: "209999993",
      total: "299999990",
    });
    expect(simulated(workspace, "nusa")).toMatchObject({
      rank: 1,
      tied: false,
      tkdn: { services: "0.3" },
      preference: { goods: true, services: true },
    });
  });

  it("puts the Vendor at a middle rank, moving up or down", () => {
    const start = open([hasilEvaluasi({}, ranked)]);
    const up = apply(start, "cakra", 2);
    expect(vendor(up, "cakra").form.combined.total).toBe("1328158672");
    expect(simulated(up, "cakra")).toMatchObject({ rank: 2, tied: false });
    const down = apply(start, "nusa", 2);
    expect(vendor(down, "nusa").form.combined.total).toBe("1337274212");
    expect(down.results.map((row) => [row.vendorId, row.rank, row.tied])).toEqual([
      ["borneo", 1, false],
      ["nusa", 2, false],
      ["cakra", 3, false],
    ]);
    const last = apply(start, "nusa", 3);
    expect(vendor(last, "nusa").form.combined.total).toBe("1460433897");
    expect(simulated(last, "nusa")).toMatchObject({ rank: 3, tied: false });
  });

  it("replaces an earlier jumlah and aims from the table the other edits leave", () => {
    // The jumlah is changed first, then one line. Terapkan replaces that jumlah, so the new one is
    // split over the Titik Awal table with only the line changed: TKDN barang 49/101 there.
    let workspace = open([hasilEvaluasi({}, ranked)]);
    workspace = edit(workspace, "borneo", combined("total"), "1400000000");
    workspace = edit(workspace, "borneo", line("goods", 0, "domestic"), "400000000");
    // Aimed from the table as it is now it would be Rp1.318.974.108; the box shows what Terapkan
    // will type instead.
    expect(whatIf.target(workspace, "borneo", 1)).toMatchObject({
      total: "1319912226",
      offerTotal: { now: "1375352940", target: "1337912226" },
      offerChange: "-0.02722262258006297641680251179744451631448143049013",
    });
    workspace = apply(workspace, "borneo", 1);
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: line("goods", 0, "domestic"), value: "400000000" },
      { vendorId: "borneo", cell: combined("total"), value: "1319912226" },
    ]);
    expect(simulated(workspace, "borneo")).toMatchObject({ rank: 1, tied: false });
  });

  it("applies nothing when the Harga Target is held or cannot be reached", () => {
    expect(whatIf.applyTarget(open([hasilEvaluasi({}, ranked)]), "nusa", 1)).toBeUndefined();
    expect(whatIf.applyTarget(open([hasilEvaluasi()]), "borneo", 2)).toBeUndefined();
  });
});

describe("Urungkan Terapkan", () => {
  function edited() {
    let workspace = open([hasilEvaluasi({}, ranked)]);
    workspace = edit(workspace, "cakra", { kind: "knb" }, "15000000");
    workspace = edit(workspace, "borneo", combined("total"), "1400000000");
    return edit(workspace, "borneo", line("goods", 0, "domestic"), "400000000");
  }

  it("brings the simulation back exactly as it was before Terapkan", () => {
    const before = edited();
    const { workspace, applied } = whatIf.applyTarget(before, "borneo", 1)!;
    expect(applied).toMatchObject({ vendorId: "borneo", rank: 1 });
    expect(whatIf.canUndoTarget(workspace, applied)).toBe(true);
    expect(whatIf.undoTarget(workspace, applied)).toEqual(before);
  });

  it("is only available while the simulation has not changed since", () => {
    const { workspace, applied } = whatIf.applyTarget(edited(), "borneo", 1)!;
    const changed = edit(workspace, "nusa", { kind: "knb" }, "20000000");
    expect(whatIf.canUndoTarget(changed, applied)).toBe(false);
    expect(whatIf.undoTarget(changed, applied)).toBeUndefined();
    expect(whatIf.canUndoTarget(whatIf.resetAll(workspace), applied)).toBe(false);
  });
});

describe("Skenario Tersimpan", () => {
  const titikAwal = hasilEvaluasi({}, ranked);
  /** One session: Skenario Tersimpan in memory, saved one minute apart. */
  function session() {
    let minute = 0;
    const scenarios = createSessionScenarios({
      now: () => new Date(Date.UTC(2026, 10, 15, 3, minute++)),
    });
    const unused = () => Promise.reject(new Error("Tidak dipakai di tes ini"));
    const hea = createHEAUseCases(
      { setPreferences: unused, confirmPreferences: unused, evaluateHEA: unused },
      async () => {},
      decimalHEACalculator,
      scenarios,
      { pdf: unused },
    );
    return { scenarios, hea };
  }
  /** Cakra's KNB down by Rp5.000.000: its HEA drops by exactly that, ranks stay. */
  const cakraKnb = () => edit(open([titikAwal]), "cakra", { kind: "knb" }, "15000000");

  it("keeps the Titik Awal, Preferensi and ambang, each edit, the results before and after and the Harga Target", async () => {
    const { hea } = session();
    const saved = await hea.saveScenario(cakraKnb(), {
      name: "  Cakra turunkan KNB ",
      note: " Untuk rapat Negosiasi Opsi ",
    });
    expect(saved).toMatchObject({
      procurementId: "proc",
      name: "Cakra turunkan KNB",
      note: "Untuk rapat Negosiasi Opsi",
      savedAt: "2026-11-15T03:00:00.000Z",
    });
    const { simulation, targets } = saved;
    expect(simulation.titikAwal).toMatchObject({
      id: "result-1",
      createdAt: "2026-11-14T02:40:00.000Z",
    });
    expect(simulation.preferences).toEqual({ goods: "0.15", services: "0.075" });
    expect(simulation.thresholds).toEqual({ goods: "0.25", services: "0.30" });
    expect(simulation.edits).toEqual([
      { vendorId: "cakra", cell: { kind: "knb" }, value: "15000000" },
    ]);
    expect(simulation.titikAwal.results.map((row) => [row.vendorId, row.hea, row.rank])).toEqual([
      ["nusa", NUSA_HEA, 1],
      ["borneo", BORNEO_HEA, 2],
      ["cakra", CAKRA_HEA, 3],
    ]);
    expect(simulation.results.map((row) => [row.vendorId, row.hea, row.rank])).toEqual([
      ["nusa", NUSA_HEA, 1],
      ["borneo", BORNEO_HEA, 2],
      ["cakra", "1409428453.9473684210526315789473684210526315789474", 3],
    ]);
    expect(targets.borneo[0]).toEqual({
      status: "reachable",
      costs: "down",
      change: "0.02772075409440715825021562870217411412124077070147",
      total: "1322299774",
      offerTotal: { now: "1378000000", target: "1340299774" },
      offerChange: "-0.02735865457184325108853410740203193033381712626996",
    });
    expect(targets.nusa[0]).toEqual({ status: "held" });
    expect(targets.cakra[2]).toEqual({ status: "held" });
    expect(Object.values(targets).map((ranks) => ranks.length)).toEqual([3, 3, 3]);
  });

  it("stays as saved while the simulation goes on, and cannot be changed", async () => {
    const { hea, scenarios } = session();
    const workspace = cakraKnb();
    const saved = await hea.saveScenario(workspace, { name: "Cakra turunkan KNB", note: "" });
    edit(workspace, "nusa", { kind: "knb" }, "40000000");
    expect(scenarios.getSnapshot()).toEqual([saved]);
    expect(saved.simulation.edits).toEqual([
      { vendorId: "cakra", cell: { kind: "knb" }, value: "15000000" },
    ]);
    expect(() => {
      (saved.simulation.edits as unknown[]).push("ubah");
    }).toThrow();
    expect(() => {
      (saved.simulation.results[0] as { hea: string }).hea = "0";
    }).toThrow();
    expect(saved.simulation.results[0].hea).toBe(NUSA_HEA);
  });

  it("needs a name and stores nothing without one", async () => {
    const { hea, scenarios } = session();
    await expect(hea.saveScenario(cakraKnb(), { name: "   ", note: "Catatan" })).rejects.toThrow(
      "Nama skenario wajib diisi.",
    );
    expect(scenarios.getSnapshot()).toEqual([]);
  });

  it("lists the Skenario Tersimpan of the Pengadaan newest first, with Peringkat 1 of each", async () => {
    const { hea, scenarios } = session();
    const cakra = await hea.saveScenario(cakraKnb(), { name: "Cakra turunkan KNB", note: "" });
    const elsewhere = hasilEvaluasi({ id: "lain-1", procurementId: "lain" }, ranked);
    const opened = whatIf.open([elsewhere], "lain");
    if (opened.status !== "ready") throw new Error("Pengadaan lain tidak terbuka");
    await hea.saveScenario(opened.workspace, { name: "Pengadaan lain", note: "" });
    const borneo = await hea.saveScenario(
      whatIf.applyTarget(open([titikAwal]), "borneo", 1)!.workspace,
      { name: "Borneo ke peringkat 1", note: "Dari rekan" },
    );
    expect(whatIf.savedScenarios(scenarios.getSnapshot(), [titikAwal, elsewhere], "proc")).toEqual([
      { scenario: borneo, old: false, leaders: ["PT Borneo Teknik"] },
      { scenario: cakra, old: false, leaders: ["PT Nusa Teknik Mandiri"] },
    ]);
  });

  it("continues from a Skenario Tersimpan as a new simulation; saving again makes a new one", async () => {
    const { hea, scenarios } = session();
    const saved = await hea.saveScenario(whatIf.applyTarget(cakraKnb(), "borneo", 1)!.workspace, {
      name: "Borneo ke peringkat 1",
      note: "",
    });
    const continued = whatIf.continueFrom(open([titikAwal]), saved);
    expect(continued?.edits).toEqual([
      { vendorId: "cakra", cell: { kind: "knb" }, value: "15000000" },
      { vendorId: "borneo", cell: combined("total"), value: "1322299774" },
    ]);
    expect(continued?.results).toEqual(saved.simulation.results);
    expect(continued?.results.map((row) => [row.vendorId, row.rank])).toEqual([
      ["borneo", 1],
      ["nusa", 2],
      ["cakra", 3],
    ]);

    const changed = edit(continued!, "nusa", { kind: "knb" }, "10000000");
    const again = await hea.saveScenario(changed, { name: "Nusa turunkan KNB", note: "" });
    expect(again.id).not.toBe(saved.id);
    expect(scenarios.getSnapshot()).toEqual([again, saved]);
    expect(saved.simulation.edits).toHaveLength(2);
    expect(again.simulation.edits).toHaveLength(3);
  });

  it("keeps a typed TKDN, and continuing from it gives the same figures", async () => {
    const { hea } = session();
    let workspace = typeTkdn(open([titikAwal]), "borneo", "services", "95");
    workspace = edit(workspace, "cakra", { kind: "knb" }, "15000000");
    const saved = await hea.saveScenario(workspace, { name: "Borneo TKDN jasa 95%", note: "" });
    expect(saved.simulation.edits).toEqual([
      { vendorId: "borneo", tkdn: { section: "services", value: "0.95", adjust: "total" } },
      { vendorId: "cakra", cell: { kind: "knb" }, value: "15000000" },
    ]);
    const continued = whatIf.continueFrom(open([titikAwal]), saved)!;
    expect(continued.edits).toEqual(saved.simulation.edits);
    expect(continued.vendors).toEqual(saved.simulation.vendors);
    expect(continued.results).toEqual(saved.simulation.results);
    expect(simulated(continued, "borneo").tkdn.services).toBe("0.95");
    expect(whatIf.sameEdits(continued.edits, saved.simulation.edits)).toBe(true);
  });

  it("keeps what adjusted to a typed TKDN, and continuing from it gives the same figures", async () => {
    const { hea } = session();
    const outcome = whatIf.editTkdn(open([titikAwal]), {
      vendorId: "borneo",
      section: "services",
      text: "95",
      adjust: "foreign",
    });
    if (!("workspace" in outcome)) throw new Error(outcome.error);
    const saved = await hea.saveScenario(outcome.workspace, {
      name: "Borneo potong impor",
      note: "",
    });
    expect(saved.simulation.edits).toEqual([
      { vendorId: "borneo", tkdn: { section: "services", value: "0.95", adjust: "foreign" } },
    ]);
    const continued = whatIf.continueFrom(open([titikAwal]), saved)!;
    expect(continued.vendors).toEqual(saved.simulation.vendors);
    expect(continued.results).toEqual(saved.simulation.results);
    expect(vendor(continued, "borneo").form.servicesTotal.foreign).toBe("5894737");
    expect(whatIf.tkdnOptions(continued, "borneo", "services", "0")[1]).toEqual({
      adjust: "foreign",
      reason: "Harus di atas 0,00%",
    });
    // The same TKDN with Biaya Total tetap is another simulation.
    expect(
      whatIf.sameEdits(continued.edits, typeTkdn(continued, "borneo", "services", "95").edits),
    ).toBe(false);
  });

  it("marks a Skenario Tersimpan from an older Hasil Evaluasi as old, which cannot be continued", async () => {
    const { hea, scenarios } = session();
    const saved = await hea.saveScenario(cakraKnb(), { name: "Cakra turunkan KNB", note: "" });
    // A corrected Form A5 gives a newer Hasil Evaluasi HEA for the same Pengadaan.
    const newer = hasilEvaluasi({ id: "result-2", createdAt: "2026-11-15T01:00:00.000Z" }, ranked);
    const [listed] = whatIf.savedScenarios(scenarios.getSnapshot(), [titikAwal, newer], "proc");
    expect(listed).toMatchObject({ old: true, leaders: ["PT Nusa Teknik Mandiri"] });
    expect(whatIf.continueFrom(open([titikAwal, newer]), saved)).toBeUndefined();
    // Opened read-only, it still shows what was saved.
    expect(listed.scenario.simulation.titikAwal.id).toBe("result-1");
    expect(listed.scenario.simulation.results[2].hea).toBe(
      "1409428453.9473684210526315789473684210526315789474",
    );
  });

  it("deletes one Skenario Tersimpan and keeps the others", async () => {
    const { hea, scenarios } = session();
    const first = await hea.saveScenario(cakraKnb(), { name: "Pertama", note: "" });
    const second = await hea.saveScenario(cakraKnb(), { name: "Kedua", note: "" });
    await hea.removeScenario(first.id);
    expect(
      whatIf
        .savedScenarios(scenarios.getSnapshot(), [titikAwal], "proc")
        .map((listed) => listed.scenario),
    ).toEqual([second]);
  });
});

// Typed TKDN figures were checked with Python Decimal (precision 50) and exact fractions.
type Section = "goods" | "services";
function typeTkdn(workspace: Workspace, vendorId: string, section: Section, text: string) {
  const outcome = whatIf.editTkdn(workspace, { vendorId, section, text, adjust: "total" });
  if (!("workspace" in outcome)) throw new Error(`TKDN ditolak: ${outcome.error}`);
  return outcome.workspace;
}

describe("typing TKDN, Biaya Total tetap", () => {
  it("moves Biaya Luar Negeri jasa to Biaya Dalam Negeri until TKDN jasa is the one typed, the Jumlah Nilai Penawaran unchanged", () => {
    const workspace = typeTkdn(open([hasilEvaluasi()]), "borneo", "services", "95");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", tkdn: { section: "services", value: "0.95", adjust: "total" } },
    ]);
    const { form, titikAwalForm } = vendor(workspace, "borneo");
    // 95% of Rp320.000.000 is Biaya Dalam Negeri, split over 60 : 22 : 30; the rest over 0 : 118 : 90.
    expect(form.services).toEqual([
      { name: "Biaya Manajemen Proyek", domestic: "162857144", foreign: "0", total: "162857144" },
      { name: "Biaya Alat Kerja", domestic: "59714285", foreign: "9076924", total: "68791209" },
      { name: "Biaya Konstruksi", domestic: "81428571", foreign: "6923076", total: "88351647" },
    ]);
    expect(form.servicesTotal).toEqual({
      domestic: "304000000",
      foreign: "16000000",
      total: "320000000",
    });
    expect(form.goods).toEqual(titikAwalForm.goods);
    expect(form.offerTotal).toBe("1378000000");
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.95" },
      preference: { goods: true, services: true },
      hea: "1284158313.2072399663509809774497299937586496974302",
      rank: 3,
    });
  });

  it("loses Preferensi jasa when the typed TKDN is below the threshold, so HEA rises", () => {
    // Kembar sits exactly on the 30% threshold.
    const workspace = typeTkdn(open([hasilEvaluasi()]), "kembar", "services", "29,99");
    expect(vendor(workspace, "kembar").form.services).toEqual([
      { name: "Biaya Manajemen Proyek", domestic: "29990000", foreign: "0", total: "29990000" },
      { name: "Biaya Konstruksi", domestic: "59980000", foreign: "210030000", total: "270010000" },
    ]);
    expect(simulated(workspace, "kembar")).toMatchObject({
      tkdn: { goods: "0.4", services: "0.2999" },
      preference: { goods: true, services: false },
      hea: "1268396226.4150943396226415094339622641509433962264",
      rank: 2,
    });
    expect(vendor(workspace, "kembar").form.offerTotal).toBe("1325000000");
  });

  // Printed TKDN jasa 28% against a table ratio of 50 ÷ 200 = 25%.
  const tercetak: Offer = {
    vendorId: "tercetak",
    vendorName: "PT Tercetak Lain",
    values: {
      hpb: "1000000000",
      hpj: "200000000",
      knb: "10000000",
      tkdn_barang: "0.3",
      tkdn_jasa: "0.28",
      komponen_biaya: {
        goods: [
          {
            name: "Biaya Material Langsung",
            domestic: "300000000",
            foreign: "700000000",
            total: "1000000000",
          },
        ],
        services: [
          {
            name: "Biaya Konstruksi",
            domestic: "50000000",
            foreign: "150000000",
            total: "200000000",
          },
        ],
        printed: {
          goods: { domestic: "300000000", foreign: "700000000", total: "1000000000" },
          services: { domestic: "50000000", foreign: "150000000", total: "200000000" },
          combined: { domestic: "350000000", foreign: "850000000", total: "1200000000" },
          offerTotal: "1210000000",
        },
      },
    },
    hea: "1166937799.0430622009569377990430622009569377990431",
    rank: 1,
  };

  it("gains Preferensi jasa, counting from the printed TKDN when it differs from the table", () => {
    const workspace = typeTkdn(open([hasilEvaluasi({}, [tercetak])]), "tercetak", "services", "30");
    // r = 25% + (30% − 28%) = 27% of Rp200.000.000.
    expect(vendor(workspace, "tercetak").form.servicesTotal).toEqual({
      domestic: "54000000",
      foreign: "146000000",
      total: "200000000",
    });
    expect(workspace.titikAwal.results[0].preference.services).toBe(false);
    expect(simulated(workspace, "tercetak")).toMatchObject({
      tkdn: { goods: "0.3", services: "0.3" },
      preference: { goods: true, services: true },
      hea: "1162536821.0479521765070600484318152571916566254489",
    });
  });

  it("reaches 100% and 0% although the printed TKDN is the table ratio rounded to two decimals", () => {
    // Table ratios 84,434% and 15,996%, printed 84,43% and 16,00%: r is 1,00004 and −0,00004.
    const bulat: Offer = {
      vendorId: "bulat",
      vendorName: "PT Bulat Dua Desimal",
      values: {
        hpb: "100000000",
        hpj: "100000000",
        knb: "0",
        tkdn_barang: "0.8443",
        tkdn_jasa: "0.16",
        komponen_biaya: {
          goods: [
            {
              name: "Biaya Material Langsung",
              domestic: "80000000",
              foreign: "10000000",
              total: "90000000",
            },
            { name: "Biaya Peralatan", domestic: "4434000", foreign: "5566000", total: "10000000" },
          ],
          services: [
            {
              name: "Biaya Tenaga Kerja",
              domestic: "5996000",
              foreign: "4004000",
              total: "10000000",
            },
            {
              name: "Biaya Konstruksi",
              domestic: "10000000",
              foreign: "80000000",
              total: "90000000",
            },
          ],
          printed: {
            goods: { domestic: "84434000", foreign: "15566000", total: "100000000" },
            services: { domestic: "15996000", foreign: "84004000", total: "100000000" },
            combined: { domestic: "100430000", foreign: "99570000", total: "200000000" },
            offerTotal: "200000000",
          },
        },
      },
      hea: "188759103.35553790235611039857275361804295053011374",
      rank: 1,
    };
    let workspace = typeTkdn(open([hasilEvaluasi({}, [bulat])]), "bulat", "goods", "100");
    workspace = typeTkdn(workspace, "bulat", "services", "0%");
    const { form } = vendor(workspace, "bulat");
    expect(form.goods.map((item) => [item.domestic, item.foreign])).toEqual([
      ["94748562", "0"],
      ["5251438", "0"],
    ]);
    expect(form.services.map((item) => [item.domestic, item.foreign])).toEqual([
      ["0", "4766439"],
      ["0", "95233561"],
    ]);
    // 84,43% + (100% − 84,434%) and 16% + (0% − 15,996%): 100,00% and 0,00% once printed.
    expect(simulated(workspace, "bulat")).toMatchObject({
      tkdn: { goods: "0.99996", services: "0.00004" },
      hea: "186956975.4276978836411320406889079421283937133585",
    });
  });

  /** Refused, the TKDN changes nothing: the outcome is only the reason. */
  const refused = (workspace: Workspace, vendorId: string, section: Section, text: string) =>
    whatIf.editTkdn(workspace, { vendorId, section, text, adjust: "total" });

  it("refuses text that is not a percent, and a TKDN outside 0–100%", () => {
    const workspace = typeTkdn(open([hasilEvaluasi()]), "borneo", "goods", "60");
    for (const text of ["abc", "", "95,5,0", "1e3", "5 persen", "%"])
      expect(refused(workspace, "borneo", "services", text)).toEqual({
        error: "Masukkan persen",
      });
    for (const text of ["-5", "\u22121", "100,01", "150"])
      expect(refused(workspace, "borneo", "services", text)).toEqual({ error: "TKDN 0–100%" });
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", tkdn: { section: "goods", value: "0.6", adjust: "total" } },
    ]);
  });

  it("refuses a TKDN whose ratio falls outside 0–1, beyond the rounding of the printed TKDN", () => {
    // Printed 29% against a table ratio of 30%: 100% would need a ratio of 101%.
    const kembarLower: Offer = { ...offers[1], values: { ...kembar, tkdn_jasa: "0.29" } };
    const lower = open([hasilEvaluasi({}, [offers[0], kembarLower, offers[2]])]);
    expect(refused(lower, "kembar", "services", "100")).toEqual({ error: "TKDN tidak tercapai" });
    expect(simulated(typeTkdn(lower, "kembar", "services", "99"), "kembar").tkdn.services).toBe(
      "0.99",
    );
    // Printed 28% against 25%: 2,995% needs −0,005%, just outside; 2,996% needs −0,004%, so 0.
    const higher = open([hasilEvaluasi({}, [tercetak])]);
    expect(refused(higher, "tercetak", "services", "2,995")).toEqual({
      error: "TKDN tidak tercapai",
    });
    expect(
      vendor(typeTkdn(higher, "tercetak", "services", "2,996"), "tercetak").form.servicesTotal,
    ).toEqual({ domestic: "0", foreign: "200000000", total: "200000000" });
  });

  it("refuses a TKDN that has to move an amount whose Komponen Biaya are all Rp0, naming it", () => {
    let workspace = open([hasilEvaluasi()]);
    const noForeign = edit(workspace, "borneo", subtotal("services", "foreign"), "0");
    expect(refused(noForeign, "borneo", "services", "80")).toEqual({
      error: "Semua Biaya Luar Negeri Rp0",
    });
    const noDomestic = edit(workspace, "borneo", subtotal("services", "domestic"), "0");
    expect(refused(noDomestic, "borneo", "services", "50")).toEqual({
      error: "Semua Biaya Dalam Negeri Rp0",
    });
    workspace = edit(workspace, "borneo", subtotal("services", "total"), "0");
    expect(refused(workspace, "borneo", "services", "50")).toEqual({ error: "Biaya Total Rp0" });
    expect(workspace.edits).toHaveLength(1);
  });

  const borneoServices = (value: string) => ({
    vendorId: "borneo",
    tkdn: { section: "services" as const, value, adjust: "total" as const },
  });

  it("replaces an earlier TKDN of the same section and moves it to the end, like a cell", () => {
    let workspace = typeTkdn(open([hasilEvaluasi()]), "borneo", "services", "95");
    workspace = edit(workspace, "borneo", { kind: "knb" }, "8000000");
    workspace = typeTkdn(workspace, "borneo", "goods", "60");
    workspace = typeTkdn(workspace, "borneo", "services", "90");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", cell: { kind: "knb" }, value: "8000000" },
      { vendorId: "borneo", tkdn: { section: "goods", value: "0.6", adjust: "total" } },
      borneoServices("0.9"),
    ]);
    expect(vendor(workspace, "borneo").typed).toEqual(["knb", "tkdn:goods", "tkdn:services"]);
    expect(simulated(workspace, "borneo").tkdn).toEqual({ goods: "0.6", services: "0.9" });
    expect(whatIf.sameEdits(workspace.edits, workspace.edits)).toBe(true);
    expect(
      whatIf.sameEdits(workspace.edits, typeTkdn(workspace, "borneo", "services", "95").edits),
    ).toBe(false);
  });

  it("resets one TKDN and keeps every other edit; Reset Vendor and Reset Semua remove it too", () => {
    let workspace = edit(open([hasilEvaluasi()]), "kembar", { kind: "knb" }, "20000000");
    workspace = typeTkdn(workspace, "borneo", "services", "95");
    workspace = typeTkdn(workspace, "borneo", "goods", "60");
    const reset = whatIf.resetTkdn(workspace, "borneo", "services");
    expect(reset.edits).toEqual([
      { vendorId: "kembar", cell: { kind: "knb" }, value: "20000000" },
      { vendorId: "borneo", tkdn: { section: "goods", value: "0.6", adjust: "total" } },
    ]);
    expect(vendor(reset, "borneo").form.services).toEqual(
      vendor(reset, "borneo").titikAwalForm.services,
    );
    expect(simulated(reset, "borneo").tkdn).toEqual({ goods: "0.6", services: "0.35" });
    expect(whatIf.resetVendor(workspace, "borneo").edits).toEqual([
      { vendorId: "kembar", cell: { kind: "knb" }, value: "20000000" },
    ]);
    expect(whatIf.resetAll(workspace)).toEqual(open([hasilEvaluasi()]));
  });

  it("applies to the table the earlier edits left, so Biaya Total tetap means the new one", () => {
    // Biaya Alat Kerja jasa Biaya Luar Negeri down by Rp40.000.000: Biaya Total jasa Rp280.000.000.
    let workspace = edit(
      open([hasilEvaluasi()]),
      "borneo",
      line("services", 1, "foreign"),
      "78000000",
    );
    workspace = typeTkdn(workspace, "borneo", "services", "95");
    expect(
      vendor(workspace, "borneo").form.services.map((item) => [item.domestic, item.foreign]),
    ).toEqual([
      ["142500000", "0"],
      ["52250000", "6500000"],
      ["71250000", "7500000"],
    ]);
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.95" },
      hea: "1246818756.6144745054408292855010718840737022061816",
    });
  });

  it("lets a Komponen Biaya typed afterwards move TKDN again", () => {
    let workspace = typeTkdn(open([hasilEvaluasi()]), "borneo", "services", "95");
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "20000000");
    expect(workspace.edits).toEqual([
      borneoServices("0.95"),
      { vendorId: "borneo", cell: line("services", 1, "foreign"), value: "20000000" },
    ]);
    // 304.000.000 ÷ 330.923.076.
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.91864249442671081662494881438851366170668617863325" },
      hea: "1295034560.6860704132580611114541333563460536924601",
    });
  });

  it("keeps the typed TKDN when Harga Target is applied afterwards", () => {
    const typed = typeTkdn(open([hasilEvaluasi({}, ranked)]), "borneo", "services", "95");
    const { workspace } = whatIf.applyTarget(typed, "borneo", 1)!;
    expect(workspace.edits).toEqual([
      borneoServices("0.95"),
      { vendorId: "borneo", cell: combined("total"), value: expect.any(String) },
    ]);
    expect(simulated(workspace, "borneo").rank).toBe(1);
    // Only the rupiah left over from splitting the Harga Target can move it.
    const { tkdn } = simulated(workspace, "borneo");
    expect(Math.abs(Number(tkdn.services) - 0.95)).toBeLessThan(0.000001);
    expect(Math.abs(Number(tkdn.goods) - 0.5)).toBeLessThan(0.000001);
  });

  it("leaves the table alone when a reset before the typed TKDN puts it out of reach", () => {
    let workspace = edit(open([hasilEvaluasi()]), "borneo", subtotal("services", "foreign"), "0");
    workspace = edit(workspace, "borneo", line("services", 1, "foreign"), "10000000");
    workspace = typeTkdn(workspace, "borneo", "services", "80");
    // Without the Biaya Alat Kerja amount every Biaya Luar Negeri jasa is Rp0 again.
    const reset = whatIf.resetCell(workspace, "borneo", line("services", 1, "foreign"));
    expect(reset.edits).toHaveLength(2);
    expect(vendor(workspace, "borneo").unreached).toEqual([]);
    // Kept, so it can be reset, but marked as not reached: it changed nothing.
    expect(vendor(reset, "borneo").typed).toEqual(["subtotal:services:foreign", "tkdn:services"]);
    expect(vendor(reset, "borneo").unreached).toEqual(["tkdn:services"]);
    expect(vendor(reset, "borneo").form).toEqual(
      vendor(
        edit(open([hasilEvaluasi()]), "borneo", subtotal("services", "foreign"), "0"),
        "borneo",
      ).form,
    );
    expect(simulated(reset, "borneo").tkdn.services).toBe("1");
  });

  it("types TKDN of a Vendor without Komponen Biaya at the HPB and HPJ level", () => {
    const workspace = typeTkdn(open([hasilEvaluasi()]), "nusa", "goods", "60");
    expect(vendor(workspace, "nusa").form.goodsTotal).toEqual({
      domestic: "600000000",
      foreign: "400000000",
      total: "1000000000",
    });
    expect(simulated(workspace, "nusa")).toMatchObject({
      tkdn: { goods: "0.6", services: "0.3" },
      hea: "1235829725.6678854220407797043583589421502433772235",
      rank: 1,
    });
  });
});

describe("typing TKDN, what adjusts", () => {
  const adjusted = (
    workspace: Workspace,
    vendorId: string,
    section: Section,
    text: string,
    adjust: "total" | "foreign" | "domestic",
  ) => whatIf.editTkdn(workspace, { vendorId, section, text, adjust });
  const typeAdjusted = (...args: Parameters<typeof adjusted>) => {
    const outcome = adjusted(...args);
    if (!("workspace" in outcome)) throw new Error(`TKDN ditolak: ${outcome.error}`);
    return outcome.workspace;
  };

  it("Biaya Luar Negeri: keeps Biaya Dalam Negeri and cuts Biaya Luar Negeri, so the price goes down", () => {
    const workspace = typeAdjusted(open([hasilEvaluasi()]), "borneo", "services", "95", "foreign");
    expect(workspace.edits).toEqual([
      { vendorId: "borneo", tkdn: { section: "services", value: "0.95", adjust: "foreign" } },
    ]);
    const { form, titikAwalForm } = vendor(workspace, "borneo");
    // 112.000.000 × 5% ÷ 95% = 5.894.736,8…, split over 0 : 118 : 90.
    expect(form.services.map((item) => [item.domestic, item.foreign])).toEqual([
      ["60000000", "0"],
      ["22000000", "3344130"],
      ["30000000", "2550607"],
    ]);
    expect(form.goods).toEqual(titikAwalForm.goods);
    expect(form.offerTotal).toBe("1175894737");
    expect(simulated(workspace, "borneo")).toMatchObject({
      tkdn: { goods: "0.5", services: "0.94999999872767857313257333955458927738224650350592" },
      preference: { goods: true, services: true },
    });
  });

  it("Biaya Dalam Negeri: keeps Biaya Luar Negeri and adds Biaya Dalam Negeri, so the price goes up", () => {
    const workspace = typeAdjusted(open([hasilEvaluasi()]), "borneo", "services", "95", "domestic");
    const { form } = vendor(workspace, "borneo");
    // 95% × 208.000.000 ÷ 5% = 3.952.000.000, split over 60 : 22 : 30.
    expect(form.services.map((item) => [item.domestic, item.foreign])).toEqual([
      ["2117142858", "0"],
      ["776285714", "118000000"],
      ["1058571428", "90000000"],
    ]);
    expect(form.offerTotal).toBe("5218000000");
    expect(simulated(workspace, "borneo").tkdn).toEqual({ goods: "0.5", services: "0.95" });
  });

  it("refuses the end each option cannot reach, with the TKDN it must stay above or below", () => {
    const workspace = open([hasilEvaluasi()]);
    // Biaya Luar Negeri alone cannot make Biaya Dalam Negeri zero, nor Biaya Dalam Negeri alone
    // Biaya Luar Negeri.
    expect(adjusted(workspace, "borneo", "services", "0", "foreign")).toEqual({
      error: "Harus di atas 0,00%",
    });
    expect(adjusted(workspace, "borneo", "services", "100", "domestic")).toEqual({
      error: "Harus di bawah 100,00%",
    });
    expect(typeAdjusted(workspace, "borneo", "services", "100", "foreign").edits).toHaveLength(1);
    expect(typeAdjusted(workspace, "borneo", "services", "0", "domestic").edits).toHaveLength(1);
    // Printed 29% against a table ratio of 30%: the ends are −1% and 99%.
    const kembarLower: Offer = { ...offers[1], values: { ...kembar, tkdn_jasa: "0.29" } };
    const lower = open([hasilEvaluasi({}, [offers[0], kembarLower, offers[2]])]);
    expect(adjusted(lower, "kembar", "services", "99", "domestic")).toEqual({
      error: "Harus di bawah 99,00%",
    });
    expect(adjusted(lower, "kembar", "services", "100", "domestic")).toEqual({
      error: "TKDN tidak tercapai",
    });
  });

  it("refuses an option whose fixed amount is Rp0, since the other cannot move alone", () => {
    const workspace = open([hasilEvaluasi()]);
    const noForeign = edit(workspace, "borneo", subtotal("services", "foreign"), "0");
    expect(adjusted(noForeign, "borneo", "services", "80", "domestic")).toEqual({
      error: "Biaya Luar Negeri Rp0",
    });
    expect(adjusted(noForeign, "borneo", "services", "80", "foreign")).toEqual({
      error: "Semua Biaya Luar Negeri Rp0",
    });
    const noDomestic = edit(workspace, "borneo", subtotal("services", "domestic"), "0");
    expect(adjusted(noDomestic, "borneo", "services", "20", "foreign")).toEqual({
      error: "Biaya Dalam Negeri Rp0",
    });
    expect(adjusted(noDomestic, "borneo", "services", "20", "domestic")).toEqual({
      error: "Semua Biaya Dalam Negeri Rp0",
    });
  });

  it("lists the three options for a TKDN, each with why it cannot reach it, from the table without that TKDN", () => {
    let workspace = open([hasilEvaluasi()]);
    expect(whatIf.tkdnOptions(workspace, "borneo", "services", "0")).toEqual([
      { adjust: "total" },
      { adjust: "foreign", reason: "Harus di atas 0,00%" },
      { adjust: "domestic" },
    ]);
    // 100% with Biaya Luar Negeri leaves no Biaya Luar Negeri jasa; the options still start from
    // the table before it, so Biaya Dalam Negeri can reach 80%.
    workspace = typeAdjusted(workspace, "borneo", "services", "100", "foreign");
    expect(whatIf.tkdnOptions(workspace, "borneo", "services", "80")).toEqual([
      { adjust: "total" },
      { adjust: "foreign" },
      { adjust: "domestic" },
    ]);
    // Without text, the TKDN typed before.
    expect(whatIf.tkdnOptions(workspace, "borneo", "services")).toEqual([
      { adjust: "total" },
      { adjust: "foreign" },
      { adjust: "domestic", reason: "Harus di bawah 100,00%" },
    ]);
    // Nothing typed, or text that is not a TKDN: every option is open.
    for (const text of [undefined, "abc"])
      expect(whatIf.tkdnOptions(workspace, "borneo", "goods", text)).toEqual([
        { adjust: "total" },
        { adjust: "foreign" },
        { adjust: "domestic" },
      ]);
    const zero = edit(open([hasilEvaluasi()]), "borneo", subtotal("services", "total"), "0");
    expect(whatIf.tkdnOptions(zero, "borneo", "services", "50")).toEqual([
      { adjust: "total", reason: "Biaya Total Rp0" },
      { adjust: "foreign", reason: "Biaya Total Rp0" },
      { adjust: "domestic", reason: "Biaya Total Rp0" },
    ]);
  });

  it("names the figures a typed TKDN moved, per option, against the table without it", () => {
    const start = edit(open([hasilEvaluasi()]), "borneo", { kind: "knb" }, "8000000");
    const moved = (adjust: "total" | "foreign" | "domestic") =>
      whatIf.tkdnMoved(
        typeAdjusted(start, "borneo", "services", "95", adjust),
        "borneo",
        "services",
      );
    // Biaya Total tetap: Biaya Dalam Negeri and Biaya Luar Negeri trade places; Biaya Manajemen
    // Proyek has no Biaya Luar Negeri, so its Biaya Total moves; the sub jumlah total does not.
    expect(moved("total")).toEqual([
      "line:services:0:domestic",
      "line:services:0:total",
      "line:services:1:domestic",
      "line:services:1:foreign",
      "line:services:1:total",
      "line:services:2:domestic",
      "line:services:2:foreign",
      "line:services:2:total",
      "subtotal:services:domestic",
      "subtotal:services:foreign",
      "combined:domestic",
      "combined:foreign",
    ]);
    expect(moved("foreign")).toEqual([
      "line:services:1:foreign",
      "line:services:1:total",
      "line:services:2:foreign",
      "line:services:2:total",
      "subtotal:services:foreign",
      "subtotal:services:total",
      "combined:foreign",
      "combined:total",
      "offerTotal",
    ]);
    expect(moved("domestic")).toEqual([
      "line:services:0:domestic",
      "line:services:0:total",
      "line:services:1:domestic",
      "line:services:1:total",
      "line:services:2:domestic",
      "line:services:2:total",
      "subtotal:services:domestic",
      "subtotal:services:total",
      "combined:domestic",
      "combined:total",
      "offerTotal",
    ]);
    // No typed TKDN in that section: nothing moved, whatever else was typed.
    expect(whatIf.tkdnMoved(start, "borneo", "services")).toEqual([]);
    expect(
      whatIf.tkdnMoved(typeAdjusted(start, "borneo", "services", "95", "total"), "borneo", "goods"),
    ).toEqual([]);
  });

  it("names the HPB and HPJ figures a typed TKDN moved for a Vendor without Komponen Biaya", () => {
    const workspace = typeAdjusted(open([hasilEvaluasi()]), "nusa", "goods", "60", "foreign");
    expect(whatIf.tkdnMoved(workspace, "nusa", "goods")).toEqual([
      "subtotal:goods:foreign",
      "subtotal:goods:total",
      "combined:foreign",
      "combined:total",
      "offerTotal",
    ]);
  });

  it("switching the option replaces the TKDN of that section instead of stacking on it", () => {
    const start = edit(open([hasilEvaluasi()]), "borneo", { kind: "knb" }, "8000000");
    let workspace = typeAdjusted(start, "borneo", "services", "95", "foreign");
    workspace = typeAdjusted(workspace, "borneo", "services", "95", "domestic");
    expect(workspace).toEqual(typeAdjusted(start, "borneo", "services", "95", "domestic"));
    workspace = typeAdjusted(workspace, "borneo", "services", "95", "total");
    expect(workspace).toEqual(typeAdjusted(start, "borneo", "services", "95", "total"));
    // Without text the option applies to the TKDN typed before, here 95,125%.
    const precise = typeAdjusted(start, "borneo", "services", "95,125", "total");
    const switched = whatIf.editTkdn(precise, {
      vendorId: "borneo",
      section: "services",
      adjust: "domestic",
    });
    expect(switched).toEqual({
      workspace: typeAdjusted(start, "borneo", "services", "95,125", "domestic"),
    });
    expect(
      whatIf.editTkdn(start, { vendorId: "borneo", section: "services", adjust: "foreign" }),
    ).toEqual({
      workspace: start,
    });
    // An option that cannot reach the TKDN changes nothing.
    expect(adjusted(workspace, "borneo", "services", "100", "domestic")).toEqual({
      error: "Harus di bawah 100,00%",
    });
    expect(workspace.edits[1]).toEqual({
      vendorId: "borneo",
      tkdn: { section: "services", value: "0.95", adjust: "total" },
    });
  });
});
