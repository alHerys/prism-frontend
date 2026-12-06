import { describe, expect, it } from "vitest";
import {
  insertWork,
  newWork,
  oeRows,
  oeStatusOf,
  removeWork,
  slotBelow,
  slotNumber,
  updateWork,
  type OeNode,
} from "./oe-workspace";

let next = 0;
const id = () => `n${++next}`;
const group = (description: string, children: OeNode[] = []): OeNode => ({
  id: id(),
  kind: "group",
  description,
  children,
});
const item = (description: string): OeNode => ({
  id: id(),
  kind: "item",
  description,
  quantity: "1",
  unit: "Ls",
  children: [],
});
const numbers = (tree: OeNode[]) => oeRows(tree).map((r) => `${r.number} ${r.node.description}`);

describe("OE Workspace tree", () => {
  it("numbers rows from their position: I, II at the top, 1.1 and 1.2.1 below", () => {
    const tree = [
      group("Persiapan", [item("Mobilisasi"), item("Pembersihan")]),
      group("Pemeliharaan", [item("Pengecatan"), group("Pipa", [item("Penggantian pipa")])]),
    ];
    expect(numbers(tree)).toEqual([
      "I Persiapan",
      "1.1 Mobilisasi",
      "1.2 Pembersihan",
      "II Pemeliharaan",
      "2.1 Pengecatan",
      "2.2 Pipa",
      "2.2.1 Penggantian pipa",
    ]);
  });

  it("shifts the numbers after an insert and after a removal", () => {
    const pipe = group("Pipa", [item("Penggantian pipa")]);
    const painting = item("Pengecatan");
    const first = group("Persiapan", [item("Mobilisasi")]);
    let tree = [first, group("Pemeliharaan", [painting, pipe])];
    const scaffold = newWork(id(), {
      kind: "item",
      description: "Perancah",
      quantity: "2,5",
      unit: "m²",
    });
    tree = insertWork(tree, { parentId: tree[1].id, index: 0 }, scaffold);
    expect(numbers(tree).slice(2)).toEqual([
      "II Pemeliharaan",
      "2.1 Perancah",
      "2.2 Pengecatan",
      "2.3 Pipa",
      "2.3.1 Penggantian pipa",
    ]);
    tree = insertWork(tree, { parentId: null, index: 0 }, group("Umum"));
    expect(numbers(tree)[0]).toBe("I Umum");
    expect(numbers(tree)[1]).toBe("II Persiapan");
    expect(numbers(tree)[4]).toBe("3.1 Perancah");
    tree = removeWork(tree, first.id);
    expect(numbers(tree)).toEqual([
      "I Umum",
      "II Pemeliharaan",
      "2.1 Perancah",
      "2.2 Pengecatan",
      "2.3 Pipa",
      "2.3.1 Penggantian pipa",
    ]);
    expect(scaffold).toMatchObject({ quantity: "2.5", unit: "m²" });
  });

  it("keeps only Kelompok at the top level and Item Pekerjaan inside a Kelompok", () => {
    const tree = [group("Persiapan", [item("Mobilisasi")])];
    expect(() => insertWork(tree, { parentId: null, index: 1 }, item("Lepas"))).toThrow(
      "Item pekerjaan harus berada di dalam kelompok.",
    );
    expect(() =>
      insertWork(tree, { parentId: tree[0].children[0].id, index: 0 }, item("Anak item")),
    ).toThrow("Item pekerjaan harus berada di dalam kelompok.");
    expect(() => insertWork(tree, { parentId: "x", index: 0 }, item("Hilang"))).toThrow();
    expect(oeRows(tree)).toHaveLength(2);
  });

  it("removes a Kelompok with everything inside it", () => {
    const inner = group("Pipa", [item("Penggantian pipa"), item("Pengelasan")]);
    const tree = [group("Persiapan", [item("Mobilisasi")]), group("Pemeliharaan", [inner])];
    const left = removeWork(tree, tree[1].id);
    expect(numbers(left)).toEqual(["I Persiapan", "1.1 Mobilisasi"]);
    expect(numbers(removeWork(tree, inner.id))).toEqual([
      "I Persiapan",
      "1.1 Mobilisasi",
      "II Pemeliharaan",
    ]);
  });

  it("adds below a Kelompok as its first row and below an Item right after it", () => {
    const mobilisation = item("Mobilisasi");
    const tree = [group("Persiapan", [mobilisation, item("Pembersihan")])];
    expect(slotBelow(tree, tree[0].id)).toEqual({ parentId: tree[0].id, index: 0 });
    expect(slotBelow(tree, mobilisation.id)).toEqual({ parentId: tree[0].id, index: 1 });
    expect(slotNumber(tree, { parentId: tree[0].id, index: 1 })).toBe("1.2");
    expect(slotNumber(tree, { parentId: null, index: 1 })).toBe("II");
  });

  it("changes the uraian, kuantitas and satuan of a row and checks what is typed", () => {
    const tree = [group("Persiapan", [item("Mobilisasi")])];
    const target = tree[0].children[0].id;
    const changed = updateWork(tree, target, {
      description: " Demobilisasi ",
      quantity: "3",
      unit: "unit",
    });
    expect(changed[0].children[0]).toMatchObject({
      description: "Demobilisasi",
      quantity: "3",
      unit: "unit",
    });
    expect(tree[0].children[0].description).toBe("Mobilisasi");
    expect(() => updateWork(tree, target, { description: " " })).toThrow(
      "Uraian pekerjaan wajib diisi.",
    );
    expect(() => updateWork(tree, target, { quantity: "dua" })).toThrow();
    expect(() =>
      newWork(id(), { kind: "item", description: "Galian", quantity: "1", unit: " " }),
    ).toThrow("Satuan wajib diisi.");
  });

  it("undoes Pakai acuan mirip for a new uraian or Satuan Standar, not for a new kuantitas", () => {
    const valve: OeNode = { ...item("Katup gerbang"), unit: "m2", useSimilar: true };
    const tree = [group("Peralatan", [valve])];
    const used = (patch: Parameters<typeof updateWork>[2]) =>
      updateWork(tree, valve.id, patch)[0].children[0].useSimilar;
    expect(used({ quantity: "4" })).toBe(true);
    expect(used({ description: " Katup gerbang ", unit: "m²" })).toBe(true);
    expect(used({ description: "Katup gerbang baja" })).toBeUndefined();
    expect(used({ unit: "m" })).toBeUndefined();
  });
});

describe("OE status of a Pengadaan", () => {
  const oe = { procurementId: "p1", kind: "OE" as const };
  it("is Diunggah with a current OE file, else follows its OE Workspace Draft", () => {
    const draft = { procurementId: "p2", status: "draft" as const, tree: [], savedAt: "" };
    expect(oeStatusOf("p1", [draft], [oe])).toBe("uploaded");
    expect(oeStatusOf("p1", [], [{ ...oe, removedAt: "2026-11-01" }])).toBe("none");
    expect(oeStatusOf("p2", [draft], [oe])).toBe("draft");
    expect(oeStatusOf("p3", [draft], [oe])).toBe("none");
  });

  it("is Selesai while the OE the Workspace finished is the current OE of the Pengadaan", () => {
    const done = {
      procurementId: "p1",
      status: "done" as const,
      tree: [],
      savedAt: "",
      documentId: "oe-1",
    };
    const file = { ...oe, id: "oe-1" };
    expect(oeStatusOf("p1", [done], [file])).toBe("done");
    // Replaced by an upload, it is the upload that counts; removed, the Pengadaan has no OE.
    expect(
      oeStatusOf(
        "p1",
        [done],
        [
          { ...file, supersededBy: "oe-2" },
          { ...oe, id: "oe-2" },
        ],
      ),
    ).toBe("uploaded");
    expect(oeStatusOf("p1", [done], [{ ...file, removedAt: "2026-11-27" }])).toBe("none");
  });
});
