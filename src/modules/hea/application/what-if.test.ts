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
const line = (section: "goods" | "services", index: number, column: "domestic" | "foreign") =>
  ({ kind: "line", section, index, column }) as const;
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
