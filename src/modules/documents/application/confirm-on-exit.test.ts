import { expect, it } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../testing/application";
import { vendorPriceResult } from "../../price-deviation/application/vendor-result";

function session() {
  const runtime = createLocalRuntime();
  const application = createTestApplication(runtime);
  const find = (id: string) =>
    runtime.documents.queries.getSnapshot().documents.find((document) => document.id === id)!;
  return { runtime, commands: application.documents.commands, find };
}

it("confirms an opened Form A5 once, with its warnings recorded as seen", async () => {
  const { commands, find, runtime } = session();
  await expect(commands.confirmOnExit(find("doc-22"))).resolves.toBe("confirm");
  expect(find("doc-22").status).toBe("CONFIRMED");
  expect(find("doc-22").acknowledged).toBe(true);
  const events = runtime.documents.queries.getSnapshot().documents.length;
  await expect(commands.confirmOnExit(find("doc-22"))).resolves.toBe("settled");
  expect(runtime.documents.queries.getSnapshot().documents.length).toBe(events);
});

it("leaves documents that were not opened as drafts", async () => {
  const { commands, find } = session();
  await commands.confirmOnExit(find("doc-22"));
  expect(find("doc-21").status).toBe("REVIEW_REQUIRED");
});

it("does not touch price pairs when an offer is confirmed", async () => {
  const { commands, find, runtime } = session();
  const offer = runtime.documents.queries
    .getSnapshot()
    .documents.find(
      (document) =>
        document.kind === "OFFER" && document.offerSpreadsheet && document.status !== "CONFIRMED",
    );
  if (!offer) throw new Error("Seed has no unconfirmed offer.");
  await commands.confirmOnExit(offer);
  expect(find(offer.id).status).toBe("CONFIRMED");
  expect(find(offer.id).pairs).toEqual(offer.pairs);
});

it("names a document with missing values in the Harga Timpang lock", () => {
  const { runtime } = session();
  const data = runtime.documents.queries.getSnapshot();
  const offer = data.documents.find((d) => d.kind === "OFFER" && d.status !== "CONFIRMED")!;
  const oe = data.documents.find(
    (d) => d.kind === "OE" && d.procurementId === offer.procurementId,
  )!;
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
