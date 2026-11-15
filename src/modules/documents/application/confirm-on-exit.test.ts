import { expect, it } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../testing/application";
import { vendorPriceResult } from "../../price-deviation/application/vendor-result";

function session() {
  const runtime = createLocalRuntime(true, true);
  const application = createTestApplication(runtime);
  const documents = () => runtime.documents.queries.getSnapshot().documents;
  const find = (id: string) => documents().find((document) => document.id === id)!;
  const running = (sourceId: string) =>
    documents().find((d) => d.procurementId === "proc-dermaga" && d.sourceId === sourceId)!;
  return { runtime, commands: application.documents.commands, find, running };
}

it("confirms an opened Form A5 once, with its warnings recorded as seen", async () => {
  const { commands, find, runtime } = session();
  const { id, warnings } = await runtime.documents.gateway.uploadDocument({
    procurementId: "proc-proteksi-kebakaran",
    vendorId: "vendor-arunika-pelita",
    kind: "FORM_A5",
    sourceId: "a5-arunika-pelita",
    name: "Form-A5-Arunika-Pelita-Safetindo.pdf",
  });
  expect(warnings).not.toEqual([]);
  await expect(commands.confirmOnExit(find(id))).resolves.toBe("confirm");
  expect(find(id).status).toBe("CONFIRMED");
  expect(find(id).acknowledged).toBe(true);
  const events = runtime.documents.queries.getSnapshot().documents.length;
  await expect(commands.confirmOnExit(find(id))).resolves.toBe("settled");
  expect(runtime.documents.queries.getSnapshot().documents.length).toBe(events);
});

it("leaves documents that were not opened as drafts", async () => {
  const { commands, running } = session();
  await commands.confirmOnExit(running("a5-lumut-samudra"));
  expect(running("a5-karang-bahari").status).toBe("REVIEW_REQUIRED");
});

it("does not touch price pairs when an offer is confirmed", async () => {
  const { commands, find, running } = session();
  const offer = running("bid-karang-bahari");
  expect(offer.offerSpreadsheet).toBeDefined();
  expect(offer.status).toBe("REVIEW_REQUIRED");
  await commands.confirmOnExit(offer);
  expect(find(offer.id).status).toBe("CONFIRMED");
  expect(find(offer.id).pairs).toEqual(offer.pairs);
});

it("names a document with missing values in the Harga Timpang lock", () => {
  const { runtime, running } = session();
  const data = runtime.documents.queries.getSnapshot();
  const offer = running("bid-karang-bahari");
  const oe = running("oe-dermaga");
  const broken = {
    ...oe,
    status: "REVIEW_REQUIRED" as const,
    ownerEstimate: {
      candidate: { rows: [{ id: "r", description: "", material: { state: "UNAVAILABLE" } }] },
    },
  } as unknown as typeof oe;
  const result = vendorPriceResult(
    {
      ...data,
      documents: data.documents.map((d) => (d.id === oe.id ? broken : d)),
    } as never,
    offer.procurementId,
    offer.vendorId,
  );
  expect(result).toMatchObject({
    kind: "empty",
    reason: "oe-review",
    documentName: oe.name,
    incomplete: true,
  });
});
