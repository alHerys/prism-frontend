import { describe, expect, it } from "vitest";
import type { ResultRow } from "../domain/models";
import { buildPriceTree, filterPriceTree } from "./price-tree";

const group = (description: string, level: number, number?: string): ResultRow => ({
  description,
  group: true,
  level,
  ...(number ? { number } : {}),
});
const component = (
  description: string,
  level: number,
  category: "MATERIAL" | "SERVICE",
  classification: "TIMPANG" | "TIDAK_TIMPANG",
  number?: string,
): ResultRow => ({
  description,
  level,
  category,
  classification,
  ...(number ? { number } : {}),
});

describe("pohon Harga Timpang", () => {
  it("menaruh Item Pekerjaan di bawah Kelompok Pekerjaan sesuai tingkat", () => {
    const tree = buildPriceTree([
      group("PEKERJAAN PERSIAPAN", 0, "I"),
      component("Mobilisasi", 1, "SERVICE", "TIMPANG", "1.1"),
      component("Direksi Keet", 1, "SERVICE", "TIDAK_TIMPANG", "1.2"),
      group("PEKERJAAN SIPIL", 0, "II"),
      component("Bouwplank", 2, "SERVICE", "TIDAK_TIMPANG", "2.1.1"),
    ]);
    expect(tree.map((node) => node.row.description)).toEqual([
      "PEKERJAAN PERSIAPAN",
      "PEKERJAAN SIPIL",
    ]);
    expect(tree[0].kind).toBe("GROUP");
    expect(tree[0].children.map((node) => [node.row.number, node.kind])).toEqual([
      ["1.1", "ITEM"],
      ["1.2", "ITEM"],
    ]);
    // 2.1.1 hangs under the nearest shallower node even though 2.1 is absent.
    expect(tree[1].children.map((node) => node.row.number)).toEqual(["2.1.1"]);
  });

  it("menyatukan Material dan Jasa satu butir menjadi satu Item dengan dua Komponen Item", () => {
    const [chapter] = buildPriceTree([
      group("PEKERJAAN FINISHING", 0, "IV"),
      component("Cat dinding", 1, "MATERIAL", "TIMPANG", "4.1"),
      component("Cat dinding", 1, "SERVICE", "TIDAK_TIMPANG", "4.1"),
      component("Cat dinding", 1, "MATERIAL", "TIMPANG", "4.2"),
    ]);
    expect(chapter.children).toHaveLength(2);
    expect(chapter.children[0].parts.map((part) => part.category)).toEqual(["MATERIAL", "SERVICE"]);
    expect(chapter.children[1].parts).toHaveLength(1);
  });

  it("memperlakukan baris tanpa harga dan tanpa anak sebagai Keterangan yang melekat pada induk", () => {
    const [chapter] = buildPriceTree([
      group("PEKERJAAN PERSIAPAN", 0, "I"),
      component("Project Management", 1, "SERVICE", "TIDAK_TIMPANG", "1.3"),
      group("Project Manager, Site Manager", 2),
      group("Dokumen HSSE", 2),
    ]);
    const item = chapter.children[0];
    expect(item.kind).toBe("ITEM");
    expect(item.children).toEqual([]);
    expect(item.notes.map((note) => note.description)).toEqual([
      "Project Manager, Site Manager",
      "Dokumen HSSE",
    ]);
  });

  it("membiarkan Item berstatus tetap memiliki anak berstatus tanpa menghitung dobel", () => {
    const [chapter] = buildPriceTree([
      group("PEKERJAAN ELEKTRIKAL", 0, "III"),
      component("Panel", 1, "MATERIAL", "TIMPANG", "1.1"),
      component("MCB 6 A", 2, "MATERIAL", "TIMPANG"),
      component("MCB 4 A", 2, "MATERIAL", "TIDAK_TIMPANG"),
    ]);
    const panel = chapter.children[0];
    expect(panel.kind).toBe("ITEM");
    expect(panel.parts).toHaveLength(1);
    expect(panel.children.map((node) => node.row.description)).toEqual(["MCB 6 A", "MCB 4 A"]);
    // Own components are not counted in a node's summary; only its descendants are.
    expect(panel.counts).toEqual({ components: 2, unequal: 1 });
    expect(chapter.counts).toEqual({ components: 3, unequal: 2 });
  });

  it("menjaga dua baris bernomor sama tetap terpisah", () => {
    const [chapter] = buildPriceTree([
      group("PEKERJAAN SIPIL", 0, "II"),
      group("Pekerjaan Pembangunan Warehouse", 1, "2.1"),
      group("Pekerjaan Kolom Pedestal", 2, "2.1.4"),
      component("Bekisting", 3, "SERVICE", "TIDAK_TIMPANG", "2.1.4.1"),
      group("Pekerjaan Dinding", 2, "2.1.4"),
      component("Dinding bata", 3, "MATERIAL", "TIMPANG", "2.1.4.1"),
    ]);
    const [warehouse] = chapter.children;
    expect(warehouse.children.map((node) => node.row.description)).toEqual([
      "Pekerjaan Kolom Pedestal",
      "Pekerjaan Dinding",
    ]);
    expect(warehouse.children.map((node) => node.children.length)).toEqual([1, 1]);
    expect(new Set([chapter, warehouse, ...warehouse.children].map((n) => n.id)).size).toBe(4);
  });

  it("meringkas Kelompok dari seluruh Komponen Item turunannya, tanpa memberi status", () => {
    const [chapter] = buildPriceTree([
      group("PEKERJAAN SIPIL", 0, "II"),
      group("Pondasi", 1, "2.1"),
      component("Galian", 2, "SERVICE", "TIMPANG", "2.1.1"),
      component("Urugan", 2, "SERVICE", "TIDAK_TIMPANG", "2.1.2"),
      component("Besi", 2, "MATERIAL", "TIMPANG", "2.1.3"),
    ]);
    expect(chapter.counts).toEqual({ components: 3, unequal: 2 });
    expect(chapter.children[0].counts).toEqual({ components: 3, unequal: 2 });
    expect(chapter.parts).toEqual([]);
  });
});

describe("penyaringan pohon Harga Timpang", () => {
  const rows = [
    group("PEKERJAAN SIPIL", 0, "II"),
    group("Pondasi", 1, "2.1"),
    component("Galian tanah", 2, "SERVICE", "TIMPANG", "2.1.1"),
    component("Besi tulangan", 2, "MATERIAL", "TIDAK_TIMPANG", "2.1.2"),
    component("Besi tulangan", 2, "SERVICE", "TIMPANG", "2.1.2"),
    group("PEKERJAAN FINISHING", 0, "IV"),
    component("Cat", 1, "MATERIAL", "TIDAK_TIMPANG", "4.1"),
  ];

  it("mempertahankan Kelompok induk dari Item yang lolos dan membuang cabang kosong", () => {
    const tree = filterPriceTree(buildPriceTree(rows), { status: "TIMPANG" });
    expect(tree.map((node) => node.row.description)).toEqual(["PEKERJAAN SIPIL"]);
    expect(tree[0].children[0].children.map((node) => node.row.number)).toEqual(["2.1.1", "2.1.2"]);
  });

  it("hanya menyisakan Komponen Item yang cocok pada Item bermaterial dan berjasa", () => {
    const [chapter] = filterPriceTree(buildPriceTree(rows), { category: "SERVICE" });
    const rebar = chapter.children[0].children[1];
    expect(rebar.parts.map((part) => part.category)).toEqual(["SERVICE"]);
    expect(chapter.counts).toEqual({ components: 2, unequal: 2 });
  });

  it("mencari nomor atau uraian tanpa membedakan huruf besar", () => {
    expect(
      filterPriceTree(buildPriceTree(rows), { query: "GALIAN" })[0].children[0].children,
    ).toHaveLength(1);
    expect(filterPriceTree(buildPriceTree(rows), { query: "4.1" })[0].row.number).toBe("IV");
    expect(filterPriceTree(buildPriceTree(rows), { query: "tidak ada" })).toEqual([]);
  });

  it("menemukan Kelompok lewat judulnya dan menampilkan seluruh isinya", () => {
    const tree = filterPriceTree(buildPriceTree(rows), { query: "pondasi" });
    expect(tree.map((node) => node.row.number)).toEqual(["II"]);
    const pondasi = tree[0].children[0];
    expect(pondasi.row.description).toBe("Pondasi");
    expect(pondasi.children.map((node) => node.row.number)).toEqual(["2.1.1", "2.1.2"]);
    expect(pondasi.counts).toEqual({ components: 3, unequal: 2 });
  });

  it("tetap menerapkan filter status pada isi Kelompok yang cocok judulnya", () => {
    const tree = filterPriceTree(buildPriceTree(rows), {
      query: "pondasi",
      status: "TIDAK_TIMPANG",
    });
    expect(tree[0].children[0].children.map((node) => node.row.number)).toEqual(["2.1.2"]);
    expect(tree[0].children[0].children[0].parts.map((part) => part.category)).toEqual([
      "MATERIAL",
    ]);
  });

  it("membuang Kelompok yang cocok judulnya bila tak ada isi yang lolos filter", () => {
    expect(
      filterPriceTree(buildPriceTree(rows), { query: "finishing", status: "TIMPANG" }),
    ).toEqual([]);
  });
});
