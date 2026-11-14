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
    expect(workspace.edits.map((item) => [item.vendorId, item.cell.kind])).toEqual([
      ["kembar", "line"],
      ["borneo", "knb"],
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
