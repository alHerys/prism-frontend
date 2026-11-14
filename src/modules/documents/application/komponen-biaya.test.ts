// @vitest-environment node
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createPertaminaRuntime } from "../../../infrastructure/pertamina/runtime";
import {
  syntheticCatalog,
  syntheticCostComponents,
  syntheticSheets,
} from "../../../infrastructure/pertamina/test-data";
import { createTestApplication } from "../../../testing/application";
import type { Snapshot } from "../../evaluations/domain/models";
import type { DocumentRecord } from "../domain/models";

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL() {
        return "blob:synthetic";
      }
      static revokeObjectURL() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

// Invented figures for the standard runtime: Borneo prints a table, Nusa does not.
const borneoTable = {
  goods: [
    {
      name: "Biaya Material Langsung (Bahan Baku)",
      domestic: "430000000",
      foreign: "390000000",
      total: "820000000",
    },
    {
      name: "Biaya Peralatan (Barang Jadi)",
      domestic: "90000000",
      foreign: "130000000",
      total: "220000000",
    },
  ],
  services: [
    {
      name: "Biaya Manajemen Proyek",
      domestic: "60000000",
      foreign: "0",
      total: "60000000",
    },
    {
      name: "Biaya Alat Kerja / Fasilitas Kerja",
      domestic: "22000000",
      foreign: "118000000",
      total: "140000000",
    },
    {
      name: "Biaya Konstruksi / Fabrikasi",
      domestic: "30000000",
      foreign: "90000000",
      total: "120000000",
    },
  ],
  printed: {
    goods: { domestic: "520000000", foreign: "520000000", total: "1040000000" },
    services: { domestic: "112000000", foreign: "208000000", total: "320000000" },
    combined: { domestic: "632000000", foreign: "728000000", total: "1360000000" },
    offerTotal: "1378000000",
  },
};

function standardSession() {
  const runtime = createLocalRuntime();
  const application = createTestApplication(runtime);
  const documents = () => runtime.documents.queries.getSnapshot().documents;
  const formA5 = (vendorId: string) =>
    documents().find((d) => d.kind === "FORM_A5" && d.vendorId === vendorId)!;
  return {
    documents: application.documents.commands,
    hea: application.hea.commands,
    procurement: () =>
      runtime.procurement.queries.getSnapshot().procurements.find((p) => p.id === "proc-terminal")!,
    formA5,
  };
}

const confirmAsSaved = (
  commands: ReturnType<typeof standardSession>["documents"],
  document: DocumentRecord,
  values = document.reviewed!,
) => commands.saveReview({ document, values, pairs: [] });

it("carries a printed Komponen Biaya table from extraction through review into the Hasil Evaluasi", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  expect(borneo.candidate?.komponen_biaya).toEqual(borneoTable);

  await confirmAsSaved(s.documents, borneo, { ...borneo.reviewed!, tkdn_jasa: "0.35" });
  expect(s.formA5("vendor-borneo")).toMatchObject({
    status: "CONFIRMED",
    reviewed: { tkdn_jasa: "0.35", komponen_biaya: borneoTable },
  });

  await confirmAsSaved(s.documents, s.formA5("vendor-nusa"));
  const result = await s.hea.evaluateWithPreferences({
    procurementId: "proc-terminal",
    preferences: { preferensi_barang: "0.15", preferensi_jasa: "0.075" },
    expectedRevision: s.procurement().preferenceRevision,
    documentIds: [s.formA5("vendor-nusa").id, s.formA5("vendor-borneo").id],
  });
  const evaluated = (result.inputs as { documents: DocumentRecord[] }).documents;
  expect(evaluated.find((d) => d.vendorId === "vendor-borneo")?.reviewed?.komponen_biaya).toEqual(
    borneoTable,
  );
});

it("reviews a Form A5 without a table with its five figures, as before", async () => {
  const s = standardSession();
  const nusa = s.formA5("vendor-nusa");
  expect(nusa.candidate).not.toHaveProperty("komponen_biaya");

  await confirmAsSaved(s.documents, nusa, { ...nusa.reviewed!, knb: "26000000" });
  const saved = s.formA5("vendor-nusa");
  expect(saved.status).toBe("CONFIRMED");
  expect(saved.reviewed).toStrictEqual({
    hpb: "1000000000",
    hpj: "300000000",
    knb: "26000000",
    tkdn_barang: "0.4",
    tkdn_jasa: "0.3",
  });
});

it("keeps the printed table when only the five figures are corrected", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  await confirmAsSaved(s.documents, borneo, { ...borneo.reviewed!, knb: "19000000" });
  expect(s.formA5("vendor-borneo").reviewed).toMatchObject({
    knb: "19000000",
    komponen_biaya: borneoTable,
  });
  expect(s.formA5("vendor-borneo").candidate?.komponen_biaya).toEqual(borneoTable);
});

function pertaminaSession() {
  const runtime = createPertaminaRuntime(syntheticCatalog(), syntheticSheets());
  const application = createTestApplication(runtime);
  const documents = () => runtime.documents.queries.getSnapshot().documents;
  return {
    documents: application.documents.commands,
    intake: application.intake.commands,
    batches: () => runtime.intake.store.getSnapshot().batches,
    formA5: (procurementId: string, sourceId: string) =>
      documents().find(
        (d) =>
          d.procurementId === procurementId &&
          d.kind === "FORM_A5" &&
          d.sha256 ===
            syntheticCatalog().a5.find((a) => a.sourceId === sourceId)!.candidate.sha256 &&
          !d.supersededBy &&
          !d.removedAt,
      ),
    latestHEA: (procurementId: string) =>
      runtime.hea.queries
        .getSnapshot()
        .snapshots.find((s) => s.module === "HEA" && s.procurementId === procurementId)!,
  };
}
const evaluated = (snapshot: Snapshot, documentId: string) =>
  (snapshot.inputs as { documents: DocumentRecord[] }).documents.find((d) => d.id === documentId)
    ?.reviewed;

it("saves a Pertamina Form A5 with its table into the recalculated Hasil Evaluasi", async () => {
  const s = pertaminaSession();
  const withTable = s.formA5("proc-pertamina-complete", "HEA-001")!;
  const withoutTable = s.formA5("proc-pertamina-complete", "HEA-002")!;

  await s.documents.saveReview({
    document: withTable,
    values: { ...withTable.reviewed!, knb: "6" },
    pairs: [],
  });
  const result = s.latestHEA("proc-pertamina-complete");
  expect(evaluated(result, withTable.id)).toMatchObject({
    knb: "6",
    komponen_biaya: syntheticCostComponents(),
  });
  expect(evaluated(result, withoutTable.id)).not.toHaveProperty("komponen_biaya");
});

it("imports a new Vendor from a Form A5 that prints a table", async () => {
  const s = pertaminaSession();
  const bytes = new TextEncoder().encode("%PDF-1.7\n% Synthetic A\n%%EOF").buffer;
  const batchId = await s.intake.start("proc-pertamina-new", [
    { name: "Penyedia-A.pdf", size: bytes.byteLength, arrayBuffer: async () => bytes },
  ]);
  const item = () => s.batches().find((b) => b.id === batchId)!.items[0];
  await vi.waitFor(() => expect(item().phase).toBe("ready"));
  expect(item().values.komponen_biaya).toEqual(syntheticCostComponents());

  await s.intake.confirm(batchId, item().id);
  expect(s.formA5("proc-pertamina-new", "HEA-001")).toMatchObject({
    status: "CONFIRMED",
    candidate: { komponen_biaya: syntheticCostComponents() },
    reviewed: { komponen_biaya: syntheticCostComponents() },
  });
});

it("treats the same printed table as unchanged whatever order its fields arrive in", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  await confirmAsSaved(s.documents, borneo, { ...borneo.reviewed!, tkdn_jasa: "0.35" });
  const confirmed = s.formA5("vendor-borneo");
  const reordered = JSON.parse(
    JSON.stringify(confirmed.reviewed!.komponen_biaya, (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).reverse())
        : value,
    ),
  );
  await confirmAsSaved(s.documents, confirmed, {
    ...confirmed.reviewed!,
    komponen_biaya: reordered,
  });
  expect(s.formA5("vendor-borneo")).toMatchObject({
    status: "CONFIRMED",
    revision: confirmed.revision,
  });
});

it("rejects Form A5 values carrying a field the form does not have", async () => {
  const s = standardSession();
  const nusa = s.formA5("vendor-nusa");
  await expect(
    confirmAsSaved(s.documents, nusa, { ...nusa.reviewed!, vendor_name: "Lain" } as never),
  ).rejects.toThrow();
  expect(s.formA5("vendor-nusa").revision).toBe(nusa.revision);
});
