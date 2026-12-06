import { describe, expect, it } from "vitest";
import { estimateAid, priceRange, similarReferences, sizeNumbers } from "./estimate-aid";
import type { HistoricalItem } from "./models";

const reference = (
  id: string,
  description: string,
  unit: string,
  material?: string,
  service?: string,
): HistoricalItem => ({
  id,
  documentId: `doc-${id}`,
  documentName: `OE-${id}.xlsx`,
  description,
  functionName: "Asset Operation Kalimantan",
  period: "2025",
  unit,
  ...(material === undefined ? {} : { material }),
  ...(service === undefined ? {} : { service }),
  source: "Rincian OE · B12",
  comparable: false,
});

const painting = [
  reference("2024", "Pengecatan tangki timbun", "m²", "55000", "30000"),
  reference("2025", "Pengecatan tangki", "m²", "60000", "30000"),
  reference("2026", "Pengecatan ulang tangki timbun", "m²", "65000", "30000"),
];

describe("Bantuan Estimasi", () => {
  it("matches only the same unit and an uraian holding every typed word", () => {
    const references = [
      ...painting,
      reference("lis", "Pengecatan tangki (lis)", "m", "18000", "9000"),
      reference("pagar", "Pengecatan pagar", "m²", "25000", "15000"),
      reference("blast", "Pembersihan tangki dengan sandblasting", "m²", undefined, "42000"),
    ];
    const aid = estimateAid(references, {
      description: "pengecatan tangki",
      unit: "m²",
      quantity: "10",
    });
    expect(aid.references.map((item) => item.id)).toEqual(["2024", "2025", "2026"]);
    // The words may sit apart and in another order.
    expect(
      estimateAid(references, { description: "TIMBUN  ulang", unit: "m²", quantity: "1" })
        .references,
    ).toEqual([painting[2]]);
  });

  it("ignores the difference between capital and small letters", () => {
    const aid = estimateAid(painting, {
      description: "PENGECATAN Tangki",
      unit: "m²",
      quantity: "1",
    });
    expect(aid.references).toHaveLength(3);
  });

  it("takes the middle Material and Jasa of three references, and totals from the quantity", () => {
    const aid = estimateAid(painting, {
      description: "Pengecatan tangki",
      unit: "m²",
      quantity: "10",
    });
    expect(aid.price).toEqual({
      material: "60000",
      service: "30000",
      unitPrice: "90000",
      totalMaterial: "600000",
      totalService: "300000",
      total: "900000",
    });
  });

  it("averages the two middle values of an even number of references", () => {
    const aid = estimateAid(painting.slice(0, 2), {
      description: "tangki",
      unit: "m²",
      quantity: "2.5",
    });
    expect(aid.price).toMatchObject({
      material: "57500",
      service: "30000",
      unitPrice: "87500",
      total: "218750",
    });
  });

  it("uses the prices of a single reference", () => {
    const aid = estimateAid(painting, { description: "ulang", unit: "m²", quantity: "3" });
    expect(aid.price).toMatchObject({
      material: "65000",
      service: "30000",
      unitPrice: "95000",
      totalMaterial: "195000",
      totalService: "90000",
      total: "285000",
    });
  });

  it("counts an empty Material or Jasa as 0", () => {
    const references = [
      reference("a", "Galian tanah", "m³", undefined, "95000"),
      reference("b", "Galian tanah", "m³", "10000", "98000"),
      reference("c", "Galian tanah", "m³", "20000"),
    ];
    const aid = estimateAid(references, { description: "galian", unit: "m³", quantity: "2" });
    // Material 0, 10.000, 20.000; Jasa 0, 95.000, 98.000.
    expect(aid.price).toEqual({
      material: "10000",
      service: "95000",
      unitPrice: "105000",
      totalMaterial: "20000",
      totalService: "190000",
      total: "210000",
    });
  });

  it("gives no price without a matching reference", () => {
    expect(estimateAid(painting, { description: "Pengecatan", unit: "m", quantity: "1" })).toEqual({
      references: [],
    });
    expect(estimateAid(painting, { description: "pagar", unit: "m²", quantity: "1" })).toEqual({
      references: [],
    });
    expect(estimateAid(painting, { description: "  ", unit: "m²", quantity: "1" })).toEqual({
      references: [],
    });
  });

  it("matches every spelling of the same Satuan Standar", () => {
    const rows = [
      ["m²", ["m2", "M2", "m²"]],
      ["m³", ["m3", "M3", "m³"]],
      ["kg", ["kg", "Kg", "KG"]],
      ["l", ["ltr", "liter", "l", "L"]],
      ["ls", ["ls", "Ls", "LS"]],
    ] as const;
    for (const [standard, spellings] of rows) {
      const references = spellings.map((unit) => reference(unit, "Pekerjaan uji", unit, "1000"));
      for (const unit of [standard, ...spellings, ` ${spellings[0]} `])
        expect(
          estimateAid(references, { description: "pekerjaan", unit, quantity: "1" }).references,
          `${unit} → ${standard}`,
        ).toEqual(references);
    }
  });

  it("keeps a spelling outside the list, and bh, Ea and m', apart", () => {
    const units = ["bh", "buah", "Ea", "pcs", "unit", "m", "m'", "Set", "set", "m²"];
    const references = units.map((unit) => reference(unit, "Pekerjaan uji", unit, "1000"));
    const found = (unit: string) =>
      estimateAid(references, { description: "pekerjaan", unit, quantity: "1" }).references.map(
        (item) => item.unit,
      );
    for (const unit of units.slice(0, -1)) expect(found(unit)).toEqual([unit]);
    // Spaces at either end never count; capital letters do outside the list.
    expect(found(" Set ")).toEqual(["Set"]);
    expect(found("M²")).toEqual([]);
  });

  it("matches a number in a typed word only whole, while letters may sit inside a longer word", () => {
    const found = (description: string, uraian: string[]) =>
      estimateAid(
        uraian.map((text, index) => reference(String(index), text, "bh", "1000")),
        { description, unit: "bh", quantity: "1" },
      ).references.map((item) => item.description);
    expect(
      found("pipa 4", [
        "Pipa 14 inch",
        "Pipa 40 inch",
        "Pipa 4,5 inch",
        'Pipa 4" Sch 40',
        "Pipa 4 inch",
      ]),
    ).toEqual(['Pipa 4" Sch 40', "Pipa 4 inch"]);
    expect(found("4", ["Tangki 4.000 KL", "Tangki 14 KL", "Tangki 4 KL"])).toEqual(["Tangki 4 KL"]);
    expect(found("1,5", ["Kabel 2x1,5mm", "Kabel 2x11,5mm", "Kabel 2x1,55mm"])).toEqual([
      "Kabel 2x1,5mm",
    ]);
    expect(found("5", ["Pipa 4,5 inch"])).toEqual([]);
    expect(found("dn50", ["Flange DN500", "Flange DN50", "Flange DN50 PN16"])).toEqual([
      "Flange DN50",
      "Flange DN50 PN16",
    ]);
    expect(found("cat", ["Pengecatan tangki"])).toEqual(["Pengecatan tangki"]);
    expect(found("PIPA 4", ["pipa 4 inch"])).toEqual(["pipa 4 inch"]);
  });

  it("keeps decimal precision and refuses a quantity that is not a number", () => {
    const references = [
      reference("a", "Kabel", "m", "9007199254740993.125"),
      reference("b", "Kabel", "m", "9007199254740993.375"),
    ];
    expect(
      estimateAid(references, { description: "kabel", unit: "m", quantity: "0.1" }).price,
    ).toMatchObject({ material: "9007199254740993.25", total: "900719925474099.325" });
    for (const quantity of ["", "-1", "1,2", "NaN"])
      expect(() =>
        estimateAid(painting, { description: "tangki", unit: "m²", quantity }),
      ).toThrow();
  });

  it("spreads from the lowest to the highest Material plus Jasa, exactly", () => {
    const references = [
      reference("a", "Kabel", "m", "9007199254740993.125", "0.5"),
      reference("b", "Kabel", "m", undefined, "125000"),
      reference("c", "Kabel", "m", "60000.75", "30000"),
      reference("d", "Kabel", "m"),
    ];
    expect(priceRange(references)).toEqual({ lowest: "0", highest: "9007199254740993.625" });
    expect(priceRange(references.slice(1, 3))).toEqual({
      lowest: "90000.75",
      highest: "125000",
    });
    expect(priceRange([references[1]])).toEqual({ lowest: "125000", highest: "125000" });
    expect(priceRange([])).toBeUndefined();
  });
});

describe("Acuan Mirip", () => {
  // The same cases as the backend's rule tests: a case that differs makes both wrong.
  const candidate = (id: string, description: string, score: number, unit = "bh") => ({
    item: reference(id, description, unit, "1"),
    score,
  });
  const picked = (...args: Parameters<typeof similarReferences>) =>
    similarReferences(...args).map((item) => item.id);

  it.each([
    ["katup gerbang 6 inci", ["6"]],
    ["Gate valve 150# diameter 6 inci", ["6"]],
    ["Gate valve ANSI 150 flanged dia. 6 inci", ["6"]],
    ['Gate valve 6"', ["6"]],
    ["Flange Ø6", ["6"]],
    ["Flange DN50 PN16", ["50"]],
    ["pipa 4 inch", ["4"]],
    ["Pipa baja 4 INCH", ["4"]],
    ["Gate valve diameter 8 inci", ["8"]],
    ["Gate valve dia. 14 inci", ["14"]],
    ["Kabel NYY 4x50 mm2", ["50"]],
    ["Kabel NYY 4x50 mm²", ["50"]],
    ["Kabel 2x1,5mm", ["1.5"]],
    ["Pelat tebal 1.5 mm", ["1.5"]],
    ["Pipa 1/2 inci", ["1/2"]],
    ["Urugan pasir tebal 10 cm", ["10"]],
    // Not size numbers: mutu beton, campuran, a weight, a power.
    ["Beton mutu K-275", []],
    ["Plesteran 1 PC : 3 Psr", []],
    ["Alat pemadam api ringan powder 6 kg", []],
    ["Lampu LED kedap ledakan 40 W", []],
    ["genset", []],
  ])("reads the size numbers of %s as %j", (text, sizes) => {
    expect(sizeNumbers(text)).toEqual(new Set(sizes));
  });

  it("is not looked for once the words found 3 references", () => {
    expect(picked("katup gerbang 6 inci", 3, [candidate("a", "Gate valve 6 inci", 0.9)])).toEqual(
      [],
    );
  });

  it("takes a score at the threshold 0,75, and none below it", () => {
    expect(picked("katup gerbang 6 inci", 0, [candidate("a", "Gate valve 6 inci", 0.75)])).toEqual([
      "a",
    ]);
    expect(picked("katup gerbang 6 inci", 0, [candidate("a", "Gate valve 6 inci", 0.749)])).toEqual(
      [],
    );
  });

  it("takes only an uraian holding every size number of the words", () => {
    const candidates = [
      candidate("eight", "Gate valve diameter 8 inci", 0.81),
      candidate("fourteen", "Gate valve dia. 14 inci", 0.8),
      candidate("diameter", "Gate valve 150# diameter 6 inci", 0.79),
      candidate("dia", "Gate valve ANSI 150 flanged dia. 6 inci", 0.78),
      candidate("quote", 'Gate valve 6"', 0.77),
      candidate("slashed", "Flange Ø6", 0.76),
    ];
    expect(picked("katup gerbang 6 inci", 0, candidates)).toEqual(["diameter", "dia", "quote"]);
  });

  it("needs no other number to match", () => {
    const beton = candidate("beton", "Beton mutu K-250 campuran 1 PC : 2", 0.8, "m³");
    expect(picked("beton K-275 campuran 1 PC : 3", 0, [beton])).toEqual(["beton"]);
    // "50 mm2" asks for the size 50.
    const kabel35 = candidate("kabel 35", "Kabel NYY 4x35 mm²", 0.9, "m");
    const kabel50 = candidate("kabel 50", "Kabel NYY 4x50 mm²", 0.8, "m");
    expect(picked("kabel 50 mm2", 0, [kabel35])).toEqual([]);
    expect(picked("kabel 50 mm2", 0, [kabel50])).toEqual(["kabel 50"]);
  });

  it("tops up to 3 references, a whole uraian at a time, the most similar first", () => {
    const twoAndTwo = [
      candidate("a1", "Gate valve 150# diameter 6 inci", 0.807),
      candidate("a2", "Gate valve 150# diameter 6 inci", 0.807),
      candidate("b1", "Gate valve ANSI 150 flanged dia. 6 inci", 0.8033),
      candidate("b2", "Gate valve ANSI 150 flanged dia. 6 inci", 0.8033),
      candidate("tee", "Tee diameter 6 inci", 0.7673),
    ];
    // No word found: two uraian of two references each, four in all.
    expect(picked("katup gerbang 6 inci", 0, twoAndTwo)).toEqual(["a1", "a2", "b1", "b2"]);
    const oneEach = [
      candidate("a", "Gate valve 6 inci", 0.8),
      candidate("b", "Gate valve dia. 6 inci", 0.79),
    ];
    // Two found by words and an uraian of one reference make three: no more.
    expect(picked("katup gerbang 6 inci", 2, oneEach)).toEqual(["a"]);
    // One found by words: two more.
    expect(picked("katup gerbang 6 inci", 1, oneEach)).toEqual(["a", "b"]);
  });

  it("takes every reference of an uraian together, capital letters aside", () => {
    const candidates = [
      candidate("a", "Gate valve 6 inci", 0.8),
      candidate("b", "Gate valve dia. 6 inci", 0.79),
      candidate("A", "GATE VALVE 6 INCI", 0.78),
      candidate("c", "Gate valve 6 inci flanged", 0.77),
    ];
    expect(picked("katup gerbang 6 inci", 1, candidates)).toEqual(["a", "A"]);
  });

  it("leaves out a reference below the threshold even when its uraian is taken", () => {
    const candidates = [
      candidate("a", "Gate valve 6 inci", 0.8),
      candidate("a below", "Gate Valve 6 Inci", 0.6),
      candidate("b", "Gate valve dia. 6 inci", 0.79),
    ];
    expect(picked("katup gerbang 6 inci", 0, candidates)).toEqual(["a", "b"]);
  });

  it("takes nothing when nothing is close enough", () => {
    const candidates = [
      candidate("pompa", "Overhaul pompa", 0.61, "unit"),
      candidate("meter", "Kalibrasi meter arus", 0.61, "unit"),
    ];
    expect(picked("genset", 0, candidates)).toEqual([]);
  });

  it("prices from the Acuan Mirip of the same Satuan Standar only once they are asked for", () => {
    const references = [
      reference("word", "Katup gerbang 6 inci", "bh", "1000", "100"),
      reference("near", "Gate valve 6 inci", "bh", "3000", "300"),
      reference("other-unit", "Gate valve 6 inci", "m", "9000"),
      reference("far", "Gate valve 6 inci kuningan", "bh", "5000"),
    ];
    const scores: Record<string, number> = {
      "gate valve 6 inci": 0.8,
      "gate valve 6 inci kuningan": 0.7,
    };
    const scoreOf = (uraian: string) => scores[uraian.toLowerCase()];
    const request = { description: "katup gerbang 6 inci", unit: "bh", quantity: "2" };
    const before = estimateAid(references, request, scoreOf);
    expect(before.references.map((item) => item.id)).toEqual(["word"]);
    expect(before.similarCandidates?.map((item) => item.id)).toEqual(["near"]);
    expect(before.similarIds).toBeUndefined();
    expect(before.price).toMatchObject({ material: "1000", service: "100" });

    const used = estimateAid(references, { ...request, useSimilar: true }, scoreOf);
    expect(used.references.map((item) => item.id)).toEqual(["word", "near"]);
    expect(used.similarIds).toEqual(["near"]);
    expect(used.similarCandidates).toBeUndefined();
    expect(used.price).toMatchObject({ material: "2000", service: "200", total: "4400" });

    // Words that find nothing leave only the Acuan Mirip to show, without a price.
    expect(
      estimateAid(references, { ...request, description: "katup sorong 6 inci" }, scoreOf),
    ).toEqual({ references: [], similarCandidates: [references[1]] });
    // Without a search by meaning there are no Acuan Mirip.
    expect(estimateAid(references, { ...request, useSimilar: true })).toMatchObject({
      references: [references[0]],
    });
  });
});
