import { describe, expect, it } from "vitest";
import { createHistoricalPricesUseCases } from "../../../modules/historical-prices/application/use-cases";
import type { OeNode } from "../../../modules/historical-prices/domain/oe-workspace";
import { createLocalRuntime } from "../runtime";
import { oeWorkbook } from "../../../modules/historical-prices/domain/oe-workspace";
import { parseOwnerEstimate } from "../../owner-estimate/parser";

const setup = () => {
  const runtime = createLocalRuntime(true, true);
  const downloads: { bytes: Uint8Array<ArrayBuffer>; fileName: string }[] = [];
  const useCases = createHistoricalPricesUseCases({
    gateway: runtime.historicalPrices.gateway,
    delay: async () => {},
    documents: { availableSources: () => [] },
    evaluations: { exportSnapshot: async () => {} },
    workbook: {
      ...runtime.historicalPrices.workbook,
      download: (bytes, fileName) => downloads.push({ bytes, fileName }),
    },
  });
  const data = () => runtime.historicalPrices.queries.getSnapshot();
  return { useCases, data, downloads };
};

const tree: OeNode[] = [
  {
    id: "g1",
    kind: "group",
    description: "PEKERJAAN PERSIAPAN",
    children: [
      {
        id: "i1",
        kind: "item",
        description: "Mobilisasi",
        quantity: "1",
        unit: "Ls",
        children: [],
      },
    ],
  },
];

describe("OE Workspace Draft", () => {
  it("starts with the first work, not by opening the Pengadaan", async () => {
    const { useCases, data } = setup();
    expect(await useCases.saveWorkspaceDraft("proc-tank", [])).toBe("none");
    expect(data().workspaceDrafts).toEqual([]);
    expect(await useCases.saveWorkspaceDraft("proc-tank", tree.slice(0, 1))).toBe("draft");
    expect(data().workspaceDrafts).toMatchObject([
      { procurementId: "proc-tank", status: "draft", tree },
    ]);
  });

  it("saves the tree again and deletes the Draft back to Belum ada", async () => {
    const { useCases, data } = setup();
    await useCases.saveWorkspaceDraft("proc-tank", tree);
    const more: OeNode[] = [
      ...tree,
      { id: "g2", kind: "group", description: "PENGUJIAN", children: [] },
    ];
    expect(await useCases.saveWorkspaceDraft("proc-tank", more)).toBe("draft");
    expect(data().workspaceDrafts).toHaveLength(1);
    expect(data().workspaceDrafts[0].tree.map((n) => n.description)).toEqual([
      "PEKERJAAN PERSIAPAN",
      "PENGUJIAN",
    ]);
    // Emptying the tree keeps the Draft until it is deleted.
    expect(await useCases.saveWorkspaceDraft("proc-tank", [])).toBe("draft");
    await useCases.discardWorkspaceDraft("proc-tank");
    expect(data().workspaceDrafts).toEqual([]);
  });

  it("refuses a Pengadaan whose OE is uploaded, an unknown one and a broken tree", async () => {
    const { useCases, data } = setup();
    await expect(useCases.saveWorkspaceDraft("proc-dermaga", tree)).rejects.toThrow(
      "OE Pengadaan ini sudah diunggah.",
    );
    await expect(useCases.saveWorkspaceDraft("tidak-ada", tree)).rejects.toThrow(
      "Pengadaan tidak ditemukan.",
    );
    const loose: OeNode[] = [{ ...tree[0].children[0] }];
    await expect(useCases.saveWorkspaceDraft("proc-tank", loose)).rejects.toThrow(
      "Item pekerjaan harus berada di dalam kelompok.",
    );
    expect(data().workspaceDrafts).toEqual([]);
  });

  it("exports a Draft as an OE file named after the Pengadaan number", async () => {
    const { useCases, data, downloads } = setup();
    await useCases.saveWorkspaceDraft("proc-tank", tree);
    const procurement = data().procurements.find((p) => p.id === "proc-tank")!;
    const draft = data().workspaceDrafts.find((d) => d.procurementId === "proc-tank")!;
    await useCases.exportOe(oeWorkbook(procurement, draft.status, draft.tree));
    expect(downloads.map((d) => d.fileName)).toEqual([`OE-${procurement.number}.xlsx`]);
    const [sheet] = await parseOwnerEstimate(downloads[0].bytes.buffer);
    expect(
      sheet.rows
        .filter((row) => row.kind === "CATEGORY" || row.kind === "ITEM")
        .map((row) => [row.number, row.description, row.unit?.value ?? null]),
    ).toEqual([
      ["I", "PEKERJAAN PERSIAPAN", null],
      ["1.1", "Mobilisasi", "Ls"],
    ]);
  });
});
