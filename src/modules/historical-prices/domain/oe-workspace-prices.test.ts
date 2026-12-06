import { describe, expect, it } from "vitest";
import type { HistoricalItem } from "./models";
import { checkedTree, type OeNode } from "./oe-workspace";
import {
  aidKey,
  aidRequests,
  finishedOe,
  pricedOe,
  setTypedPrice,
  typedAmount,
  unitPriceAid,
  type UnitPriceAid,
} from "./oe-workspace-prices";

let next = 0;
const id = () => `n${++next}`;
const group = (description: string, children: OeNode[] = []): OeNode => ({
  id: id(),
  kind: "group",
  description,
  children,
});
const item = (
  description: string,
  quantity: string,
  unit: string,
  typed?: OeNode["typed"],
): OeNode => ({
  id: id(),
  kind: "item",
  description,
  quantity,
  unit,
  ...(typed ? { typed } : {}),
  children: [],
});
const reference = (
  description: string,
  unit: string,
  material?: string,
  service?: string,
): HistoricalItem => ({
  id: id(),
  documentId: "doc",
  documentName: "OE-Historis-2025.xlsx",
  description,
  functionName: "HSSE",
  period: "2025",
  unit,
  ...(material === undefined ? {} : { material }),
  ...(service === undefined ? {} : { service }),
  source: "Rincian!B4",
  comparable: false,
});

const BANK = [
  reference("Pengecatan tangki timbun", "m²", "60000", "30000"),
  reference("Pengecatan ulang tangki", "m²", "70000", "20000"),
  reference("Mobilisasi peralatan", "Ls", undefined, "1500000"),
];
/** Bantuan Estimasi of every Item of the tree, as the page would have them. */
const aidsOf = (tree: OeNode[], references = BANK) =>
  new Map(aidRequests(tree).map((r) => [aidKey(r), unitPriceAid(references, r)]));
const view = (tree: OeNode[], aids: ReadonlyMap<string, UnitPriceAid> = aidsOf(tree)) => {
  const oe = pricedOe(tree, aids);
  return {
    ...oe,
    rows: oe.rows.map((r) => ({
      number: r.number,
      typed: r.typed,
      price: r.price,
      amount: r.amount,
    })),
  };
};

describe("Harga in OE Workspace", () => {
  it("prices an Item from the Bantuan Estimasi of its uraian and satuan", () => {
    const aid = unitPriceAid(BANK, { description: "pengecatan tangki", unit: "m²" });
    expect(aid.references.map((r) => r.description)).toEqual([
      "Pengecatan tangki timbun",
      "Pengecatan ulang tangki",
    ]);
    // Two references: Material and Jasa are each the average of the two middle values.
    expect(aid.price).toEqual({ material: "65000", service: "25000" });
    expect(unitPriceAid(BANK, { description: "Galian", unit: "m³" })).toEqual({ references: [] });
  });

  it("sums each Kelompok from its rows and the OE from its Kelompok", () => {
    const tree = [
      group("Pemeliharaan", [
        item("Pengecatan tangki", "10", "m²"),
        group("Persiapan", [item("Mobilisasi", "1", "Ls"), item("Galian tanah", "4", "m³")]),
      ]),
      group("Lain-lain", [item("Mobilisasi", "2", "Ls")]),
      group("Kosong"),
    ];
    expect(view(tree)).toEqual({
      rows: [
        {
          number: "I",
          typed: false,
          price: undefined,
          amount: { material: "650000", service: "1750000", total: "2400000" },
        },
        {
          number: "1.1",
          typed: false,
          price: { material: "65000", service: "25000" },
          amount: { material: "650000", service: "250000", total: "900000" },
        },
        {
          number: "1.2",
          typed: false,
          price: undefined,
          amount: { material: "0", service: "1500000", total: "1500000" },
        },
        {
          number: "1.2.1",
          typed: false,
          price: { material: "0", service: "1500000" },
          amount: { material: "0", service: "1500000", total: "1500000" },
        },
        // Without a reference nor a typed price: Belum dihitung, and not in any sum.
        { number: "1.2.2", typed: false, price: undefined, amount: undefined },
        {
          number: "II",
          typed: false,
          price: undefined,
          amount: { material: "0", service: "3000000", total: "3000000" },
        },
        {
          number: "2.1",
          typed: false,
          price: { material: "0", service: "1500000" },
          amount: { material: "0", service: "3000000", total: "3000000" },
        },
        { number: "III", typed: false, price: undefined, amount: undefined },
      ],
      total: "5400000",
      priced: 3,
      items: 4,
    });
  });

  it("uses a typed harga satuan instead of the Bantuan Estimasi until Pakai acuan", () => {
    const paint = item("Pengecatan tangki", "2.5", "m²");
    const tree = [group("Pemeliharaan", [paint])];
    const typed = setTypedPrice(tree, paint.id, { material: "40000.5", service: "0" });
    expect(view(typed).rows[1]).toEqual({
      number: "1.1",
      typed: true,
      price: { material: "40000.5", service: "0" },
      amount: { material: "100001.25", service: "0", total: "100001.25" },
    });
    // The Bantuan Estimasi stays known, for the Acuan harga and for Pakai acuan.
    expect(pricedOe(typed, aidsOf(typed)).rows[1].aid?.price).toEqual({
      material: "65000",
      service: "25000",
    });
    const back = setTypedPrice(typed, paint.id, undefined);
    expect(back).toEqual(tree);
    expect(view(back).rows[1].amount).toEqual({
      material: "162500",
      service: "62500",
      total: "225000",
    });
  });

  it("prices an Item without reference once the Evaluator types its harga", () => {
    const dig = item("Galian tanah", "4", "m³");
    const tree = [group("Persiapan", [dig])];
    expect(view(tree)).toMatchObject({ total: "0", priced: 0, items: 1 });
    const typed = setTypedPrice(tree, dig.id, { material: "0", service: "85000" });
    expect(view(typed)).toMatchObject({ total: "340000", priced: 1, items: 1 });
  });

  it("counts x dari y item dihitung, a typed price included", () => {
    const tree = [
      group("A", [item("Pengecatan tangki", "1", "m²"), item("Galian", "1", "m³")]),
      group("B", [item("Pembersihan area", "1", "Ls", { material: "0", service: "100" })]),
    ];
    expect(view(tree)).toMatchObject({ priced: 2, items: 3, total: "90100" });
  });

  it("leaves an Item uncounted while its Bantuan Estimasi is not known yet", () => {
    const tree = [group("A", [item("Pengecatan tangki", "1", "m²")])];
    const oe = pricedOe(tree, new Map());
    expect(oe.rows[1].aid).toBeUndefined();
    expect(oe).toMatchObject({ total: "0", priced: 0, items: 1 });
  });

  it("asks one Bantuan Estimasi per uraian and Satuan Standar", () => {
    const tree = [
      group("A", [item("Mobilisasi", "1", "Ls"), item("Pengecatan", "1", "M2")]),
      group("B", [
        item("Mobilisasi", "3", "LS"),
        item("mobilisasi ", "2", "ls"),
        item("Mobilisasi", "1", "unit"),
        item("Pengecatan", "4", "m²"),
      ]),
    ];
    expect(aidRequests(tree)).toEqual([
      { description: "Mobilisasi", unit: "ls" },
      { description: "Pengecatan", unit: "m²" },
      { description: "Mobilisasi", unit: "unit" },
    ]);
    // Each Item still finds the Bantuan Estimasi asked for its Satuan Standar.
    expect(view(tree).rows.map((row) => row.price?.material)).toEqual([
      undefined,
      "0",
      "65000",
      undefined,
      "0",
      "0",
      undefined,
      "65000",
    ]);
  });

  it("reads a typed harga as Indonesians write it", () => {
    expect(typedAmount("600.000")).toBe("600000");
    expect(typedAmount("Rp 1.250,5")).toBe("1250.5");
    expect(typedAmount("")).toBe("0");
    expect(() => typedAmount("12a")).toThrow("Isi dengan angka");
    expect(() => typedAmount("-5")).toThrow("Isi dengan angka");
  });

  it("keeps a typed harga only on an Item, as decimals", () => {
    const tree = [group("A", [item("Galian", "1", "m³", { material: "10", service: "5" })])];
    expect(checkedTree(tree)).toEqual(tree);
    const onGroup = [{ ...group("A"), typed: { material: "1", service: "1" } }];
    expect(() => checkedTree(onGroup)).toThrow();
    const wrong = [group("A", [item("Galian", "1", "m³", { material: "x", service: "5" })])];
    expect(() => checkedTree(wrong)).toThrow();
    expect(() => setTypedPrice(tree, tree[0].id, { material: "1", service: "1" })).toThrow();
  });
});

describe("Selesaikan OE", () => {
  it("is refused while an Item has no harga, or without any Item", () => {
    const priced = item("Pengecatan tangki", "10", "m²");
    const unpriced = item("Pembersihan area", "1", "Ls");
    const tree = [group("Pemeliharaan", [priced, unpriced])];
    const prices = { [priced.id]: { material: "65000", service: "25000" } };
    expect(() => finishedOe(tree, prices)).toThrow("Semua Item Pekerjaan harus punya harga.");
    expect(() => finishedOe([group("Kosong")], {})).toThrow("OE belum punya Item Pekerjaan.");
    expect(() =>
      finishedOe(tree, { ...prices, [unpriced.id]: { material: "x", service: "0" } }),
    ).toThrow();
  });

  it("keeps the harga satuan of every Item as finished, and nothing for a Kelompok", () => {
    const painting = item("Pengecatan tangki", "10", "m²");
    const typed = item("Pembersihan area", "1", "Ls", { material: "0", service: "250000" });
    const tree = [group("Pemeliharaan", [painting, typed])];
    const done = finishedOe(tree, {
      [tree[0].id]: { material: "1", service: "1" },
      [painting.id]: { material: "65000.0", service: "25000" },
      [typed.id]: { material: "0", service: "250000" },
    });
    expect(done.prices).toEqual({
      [painting.id]: { material: "65000", service: "25000" },
      [typed.id]: { material: "0", service: "250000" },
    });
    // A finished OE shows those prices whatever Bank Data OE gives later; typed ones stay marked.
    const later = aidsOf(tree, [reference("Pengecatan tangki", "m²", "1", "1")]);
    expect(pricedOe(done.tree, later, done.prices).rows.map((r) => [r.price, r.typed])).toEqual([
      [undefined, false],
      [{ material: "65000", service: "25000" }, false],
      [{ material: "0", service: "250000" }, true],
    ]);
  });
});
