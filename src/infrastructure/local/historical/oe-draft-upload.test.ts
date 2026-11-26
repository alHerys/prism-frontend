import { beforeAll, expect, it } from "vitest";
import { createLocalRuntime } from "../runtime";
import { createTestApplication } from "../../../testing/application";
import { oeStatusOf, type OeNode } from "../../../modules/historical-prices/domain/oe-workspace";

const TANK = "proc-tank";
// jsdom has no object URLs; the OE file of an upload is opened through one.
beforeAll(() => {
  URL.createObjectURL ??= () => "blob:oe";
});

const tree: OeNode[] = [{ id: "g1", kind: "group", description: "PERSIAPAN", children: [] }];

const setup = () => {
  const runtime = createLocalRuntime(true, true);
  const app = createTestApplication(runtime);
  const bank = () => runtime.historicalPrices.queries.getSnapshot();
  const status = () => oeStatusOf(TANK, bank().workspaceDrafts, bank().documents);
  /** Unggah OE in Detail Pengadaan: the file is read, then its table is saved to the Pengadaan. */
  const upload = async () => {
    const bytes = await runtime.historicalPrices.workbook.write({
      procurement: { name: "Pengecatan", number: "PRC-2026-002", functionName: "HSSE" },
      status: "draft",
      lines: [{ kind: "group", number: "I", depth: 0, description: "PERSIAPAN" }],
    });
    const read = await app.documents.commands.prepareOwnerEstimate(
      { name: "OE.xlsx", size: bytes.byteLength, arrayBuffer: async () => bytes.buffer },
      () => {},
    );
    return app.documents.commands.publishOwnerEstimate({
      pendingId: read.id,
      sheetId: read.sheets[0].id,
      procurementId: TANK,
    });
  };
  return { app, status, upload };
};

it("refuses an OE upload while the Pengadaan has an OE Workspace Draft", async () => {
  const { app, status, upload } = setup();
  await app.historicalPrices.commands.saveWorkspaceDraft(TANK, tree);
  await expect(upload()).rejects.toThrow("OE sedang disusun di OE Workspace.");
  expect(status()).toBe("draft");
});

it("takes the OE upload again once the Draft is deleted", async () => {
  const { app, status, upload } = setup();
  await app.historicalPrices.commands.saveWorkspaceDraft(TANK, tree);
  await app.historicalPrices.commands.discardWorkspaceDraft(TANK);
  await expect(upload()).resolves.toMatchObject({ procurementId: TANK, kind: "OE" });
  expect(status()).toBe("uploaded");
});

it("takes the OE upload of a Pengadaan without a Draft", async () => {
  const { status, upload } = setup();
  expect(status()).toBe("none");
  await expect(upload()).resolves.toMatchObject({ procurementId: TANK, kind: "OE" });
});
