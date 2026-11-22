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

async function uploadA5(runtime: ReturnType<typeof createLocalRuntime>) {
  return runtime.documents.gateway.uploadDocument({
    procurementId: "proc-proteksi-kebakaran",
    vendorId: "vendor-arunika-pelita",
    kind: "FORM_A5",
    sourceId: "a5-arunika-pelita",
    name: "Form-A5-Arunika-Pelita-Safetindo.pdf",
  });
}

it("discards an upload never confirmed, leaving nothing of it", async () => {
  const { commands, runtime } = session();
  const uploaded = await uploadA5(runtime);
  const others = runtime.documents.queries
    .getSnapshot()
    .documents.filter((d) => d.id !== uploaded.id);
  await commands.discardUpload(uploaded);
  const after = runtime.documents.queries.getSnapshot();
  expect(after.documents.find((d) => d.id === uploaded.id)).toBeUndefined();
  expect(after.documents).toEqual(others);
  // The Vendor can upload its Form A5 again.
  await expect(uploadA5(runtime)).resolves.toMatchObject({ status: "REVIEW_REQUIRED" });
});

it("keeps a draft with the typed figures, still waiting for confirmation", async () => {
  const { commands, find, runtime } = session();
  const uploaded = await uploadA5(runtime);
  const values = { ...uploaded.reviewed!, tkdn_jasa: "0.25" };
  await commands.saveDraft(uploaded, values);
  expect(find(uploaded.id).status).toBe("REVIEW_REQUIRED");
  expect(find(uploaded.id).reviewed!.tkdn_jasa).toBe("0.25");
});

it("never discards a confirmed document", async () => {
  const { commands, find, runtime } = session();
  const uploaded = await uploadA5(runtime);
  await commands.confirmDocument(uploaded.id, uploaded.revision, true);
  await expect(commands.discardUpload(find(uploaded.id))).rejects.toMatchObject({
    code: "DOCUMENT_CONFIRMED",
  });
  expect(find(uploaded.id).status).toBe("CONFIRMED");
});

it("discards an unconfirmed Rincian Penawaran without touching other documents", async () => {
  const { commands, running, runtime } = session();
  const offer = running("bid-karang-bahari");
  expect(offer.status).toBe("REVIEW_REQUIRED");
  const others = runtime.documents.queries.getSnapshot().documents.filter((d) => d.id !== offer.id);
  await commands.discardUpload(offer);
  expect(runtime.documents.queries.getSnapshot().documents).toEqual(others);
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
