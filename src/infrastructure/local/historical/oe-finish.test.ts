import { beforeAll, describe, expect, it } from "vitest";
import { createLocalRuntime } from "../runtime";
import { createTestApplication } from "../../../testing/application";
import {
  oeStatusOf,
  oeWorkbook,
  type OeNode,
} from "../../../modules/historical-prices/domain/oe-workspace";
import { vendorPriceResult } from "../../../modules/price-deviation/application/vendor-result";

const TANK = "proc-tank";
// jsdom has no object URLs; the OE file of an upload is opened through one.
beforeAll(() => {
  URL.createObjectURL ??= () => "blob:oe";
});
/** The confirmation year in WIB, the periode an OE Pengadaan enters Bank Data OE with. */
const year = String(new Date(Date.now() + 7 * 3_600_000).getUTCFullYear());

const setup = () => {
  const runtime = createLocalRuntime(true, true);
  const app = createTestApplication(runtime);
  const bank = () => runtime.historicalPrices.queries.getSnapshot();
  const procurement = (id: string) => bank().procurements.find((p) => p.id === id)!;
  const currentOe = (id: string) =>
    bank().documents.find(
      (d) => d.procurementId === id && d.kind === "OE" && !d.removedAt && !d.supersededBy,
    );
  const status = (id: string) => oeStatusOf(id, bank().workspaceDrafts, bank().documents);
  const references = (documentId?: string) =>
    bank().historicalItems.filter((item) => item.documentId === documentId);
  /** Puts the tree in the Draft, then finishes it with these harga satuan. */
  const finish = async (
    id: string,
    tree: OeNode[],
    prices: Record<string, { material: string; service: string } | undefined>,
  ) => {
    await app.historicalPrices.commands.saveWorkspaceDraft(id, tree);
    return app.historicalPrices.commands.finishOe({ procurement: procurement(id), tree, prices });
  };
  return { runtime, app, bank, procurement, currentOe, status, references, finish };
};

const painting: OeNode = {
  id: "i1",
  kind: "item",
  description: "Pengecatan dinding pos jaga",
  quantity: "12",
  unit: "m²",
  children: [],
};
const cleaning: OeNode = {
  id: "i2",
  kind: "item",
  description: "Pembersihan area kerja",
  quantity: "1",
  unit: "Ls",
  typed: { material: "0", service: "750000" },
  children: [],
};
const tree: OeNode[] = [
  { id: "g1", kind: "group", description: "PEKERJAAN PERSIAPAN", children: [painting, cleaning] },
];
const prices = {
  i1: { material: "45000", service: "15000" },
  i2: { material: "0", service: "750000" },
};

describe("Selesaikan OE", () => {
  it("is refused while an Item has no harga, and nothing is installed", async () => {
    const { finish, currentOe, status } = setup();
    await expect(finish(TANK, tree, { i1: prices.i1 })).rejects.toThrow(
      "Semua Item Pekerjaan harus punya harga.",
    );
    expect(currentOe(TANK)).toBeUndefined();
    expect(status(TANK)).toBe("draft");
  });

  it("installs the OE as the confirmed OE Pengadaan, and its Items enter Bank Data OE", async () => {
    const { finish, bank, currentOe, status, references, procurement, app } = setup();
    const before = bank().referenceCount;
    expect(await finish(TANK, tree, prices)).toBe("done");

    const oe = currentOe(TANK)!;
    expect(oe).toMatchObject({
      name: `OE-${procurement(TANK).number}.xlsx`,
      status: "CONFIRMED",
    });
    expect(status(TANK)).toBe("done");
    expect(bank().workspaceDrafts.find((d) => d.procurementId === TANK)).toMatchObject({
      status: "done",
      documentId: oe.id,
      prices,
    });
    // The file is read back as an OE: its Items, as they print, are the references.
    expect(
      references(oe.id).map((r) => [r.description, r.unit, r.material, r.service, r.period]),
    ).toEqual([
      ["Pengecatan dinding pos jaga", "m²", "45000", "15000", year],
      ["Pembersihan area kerja", "Ls", undefined, "750000", year],
    ]);
    expect(references(oe.id).map((r) => r.functionName)).toEqual([
      procurement(TANK).functionName,
      procurement(TANK).functionName,
    ]);
    expect(bank().referenceCount).toBe(before + 2);
    expect(bank().units).toContain("m²");

    const { estimate } = await app.historicalPrices.commands.estimate({
      description: "pos jaga",
      unit: "m²",
      quantity: "2",
    });
    expect(estimate).toMatchObject({ unitPrice: "60000", total: "120000" });
    expect(estimate!.referenceIds).toEqual(
      references(oe.id)
        .slice(0, 1)
        .map((r) => r.id),
    );
  });

  it("cannot be changed once Selesai", async () => {
    const { finish, app } = setup();
    await finish(TANK, tree, prices);
    const commands = app.historicalPrices.commands;
    await expect(commands.saveWorkspaceDraft(TANK, [])).rejects.toThrow("OE ini sudah selesai.");
    await expect(commands.discardWorkspaceDraft(TANK)).rejects.toThrow("OE ini sudah selesai.");
    await expect(finish(TANK, tree, prices)).rejects.toThrow("OE ini sudah selesai.");
  });
});

describe("OE Pengadaan in Bank Data OE", () => {
  /** Uploads another OE file over the current one, through the OE upload of Detail Pengadaan. */
  async function replaceOe(
    { app, runtime, currentOe }: ReturnType<typeof setup>,
    procurement: { id: string; name: string; number: string; functionName: string },
    confirm: boolean,
  ) {
    const other: OeNode[] = [
      {
        id: "g1",
        kind: "group",
        description: "PEKERJAAN TANAH",
        children: [{ ...painting, id: "i9", description: "Galian saluran drainase", unit: "m³" }],
      },
    ];
    const bytes = await runtime.historicalPrices.workbook.write(
      oeWorkbook(procurement, "done", other, () => ({ service: "80000" })),
    );
    const documents = app.documents.commands;
    const file = {
      name: "OE-revisi.xlsx",
      size: bytes.byteLength,
      arrayBuffer: async () => bytes.buffer,
    };
    const prepared = await documents.prepareOwnerEstimate(file, () => {});
    const current = currentOe(procurement.id)!;
    const uploaded = await documents.publishOwnerEstimate({
      pendingId: prepared.id,
      sheetId: prepared.sheets[0].id,
      procurementId: procurement.id,
      replacement: { id: current.id, revision: current.revision },
    });
    if (confirm)
      await documents.saveAndConfirmOwnerEstimate({
        documentId: uploaded.id,
        expectedRevision: uploaded.revision,
        edits: [],
        acknowledged: true,
      });
    return uploaded;
  }

  it("follows the current OE: replaced, the new one enters when confirmed; removed, gone", async () => {
    const context = setup();
    const { finish, currentOe, references, procurement, bank, status, app } = context;
    await finish(TANK, tree, prices);
    const finished = currentOe(TANK)!;
    const count = bank().referenceCount;

    const uploaded = await replaceOe(context, procurement(TANK), false);
    expect(references(finished.id)).toEqual([]);
    expect(references(uploaded.id)).toEqual([]);
    expect(status(TANK)).toBe("uploaded");
    expect(bank().referenceCount).toBe(count - 2);

    await app.documents.commands.saveAndConfirmOwnerEstimate({
      documentId: uploaded.id,
      expectedRevision: uploaded.revision,
      edits: [],
      acknowledged: true,
    });
    expect(references(uploaded.id).map((r) => [r.description, r.service, r.period])).toEqual([
      ["Galian saluran drainase", "80000", year],
    ]);

    const confirmed = currentOe(TANK)!;
    await app.documents.commands.removeOwnerEstimate(TANK, confirmed.id, confirmed.revision);
    expect(references(uploaded.id)).toEqual([]);
    expect(bank().referenceCount).toBe(count - 2);
    expect(status(TANK)).toBe("none");
  });

  it("counts a confirmed OE Pengadaan of the example data, with the Fungsi of its Pengadaan", () => {
    const { currentOe, references, procurement } = setup();
    const seeded = currentOe("proc-pipa-penyalur")!;
    expect(seeded.status).toBe("CONFIRMED");
    expect(references(seeded.id).length).toBeGreaterThan(0);
    expect(new Set(references(seeded.id).map((r) => r.functionName))).toEqual(
      new Set([procurement("proc-pipa-penyalur").functionName]),
    );
    // An OE still waiting for its confirmation is not in Bank Data OE.
    expect(references(currentOe("proc-dermaga")!.id)).toEqual([]);
  });
});

describe("Harga Timpang with an OE from OE Workspace", () => {
  it("reads the rows of the confirmed OE, so a result opens for each confirmed Penawaran", async () => {
    const { finish, currentOe, app, runtime } = setup();
    const id = "proc-pipa-penyalur";
    const seeded = currentOe(id)!;
    await app.documents.commands.removeOwnerEstimate(id, seeded.id, seeded.revision);
    await finish(id, tree, prices);
    const oe = currentOe(id)!;

    const data = runtime.priceDeviation.queries.getSnapshot();
    const vendors = data.vendors.filter((v) => v.procurementId === id);
    const offers = vendors.map((v) => vendorPriceResult(data, id, v.id));
    expect(offers.length).toBeGreaterThan(0);
    for (const result of offers) {
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") continue;
      // The example Pasangan Item belong to the example OE only: none is evaluated here.
      expect(result.snapshot.rows.filter((row) => !row.group)).toEqual([]);
      expect(result.snapshot.rows.filter((row) => row.group).map((r) => r.description)).toEqual([
        "PEKERJAAN PERSIAPAN",
      ]);
      expect(result.snapshot.excluded.length).toBeGreaterThan(0);
      expect(result.snapshot.status).toBe("PARTIAL");
    }

    const offer = data.documents.find(
      (d) => d.procurementId === id && d.kind === "OFFER" && d.status === "CONFIRMED",
    )!;
    const again = await app.priceDeviation.commands.evaluateDeviation(id, oe.id, offer.id);
    expect(again.inputs).toMatchObject({ oe: { id: oe.id } });
  });
});
