// @vitest-environment node
import { createHash, webcrypto } from "node:crypto";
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
import type { CostComponents, DocumentRecord } from "../domain/models";
import type { A5ExtractionPort } from "./intake-ports";
import { SYNTHETIC_PROCUREMENTS } from "../../../infrastructure/local/fixtures/synthetic/data";
import { printedTable } from "../../../infrastructure/local/fixtures/synthetic/form-a5";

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

const vendorOf = (id: string) =>
  SYNTHETIC_PROCUREMENTS.flatMap((p) => p.vendors).find((v) => v.id === id)!;
// Karang Bahari prints a Komponen Biaya table, Rimba Arus does not.
const karangTable = printedTable(vendorOf("vendor-karang-bahari").formA5)!;

function standardSession() {
  const runtime = createLocalRuntime(true, true);
  const application = createTestApplication(runtime);
  const documents = () => runtime.documents.queries.getSnapshot().documents;
  const formA5 = (vendorId: string) =>
    documents().find((d) => d.kind === "FORM_A5" && d.vendorId === vendorId)!;
  return {
    documents: application.documents.commands,
    hea: application.hea.commands,
    procurement: () =>
      runtime.procurement.queries.getSnapshot().procurements.find((p) => p.id === "proc-dermaga")!,
    formA5,
    events: () => runtime.evaluations.queries.getSnapshot().events,
  };
}

const confirmAsSaved = (
  commands: ReturnType<typeof standardSession>["documents"],
  document: DocumentRecord,
  values = document.reviewed!,
) => commands.saveReview({ document, values, pairs: [] });

const withLine = (
  table: CostComponents,
  section: "goods" | "services",
  index: number,
  change: Partial<CostComponents["goods"][number]>,
): CostComponents => ({
  ...table,
  [section]: table[section].map((line, i) => (i === index ? { ...line, ...change } : line)),
});

it("carries a printed Komponen Biaya table from extraction through review into the Hasil Evaluasi", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  expect(karang.candidate?.komponen_biaya).toEqual(karangTable);

  await confirmAsSaved(s.documents, karang, { ...karang.reviewed!, tkdn_jasa: "0.35" });
  expect(s.formA5("vendor-karang-bahari")).toMatchObject({
    status: "CONFIRMED",
    reviewed: { tkdn_jasa: "0.35", komponen_biaya: karangTable },
  });

  await confirmAsSaved(s.documents, s.formA5("vendor-lumut-samudra"));
  const result = await s.hea.evaluateWithPreferences({
    procurementId: "proc-dermaga",
    preferences: { preferensi_barang: "0.15", preferensi_jasa: "0.075" },
    expectedRevision: s.procurement().preferenceRevision,
    documentIds: [s.formA5("vendor-lumut-samudra").id, s.formA5("vendor-karang-bahari").id],
  });
  const evaluated = (result.inputs as { documents: DocumentRecord[] }).documents;
  expect(
    evaluated.find((d) => d.vendorId === "vendor-karang-bahari")?.reviewed?.komponen_biaya,
  ).toEqual(karangTable);
});

it("reviews a Form A5 without a table with its five figures, as before", async () => {
  const s = standardSession();
  const rimba = s.formA5("vendor-rimba-arus");
  expect(rimba.candidate).not.toHaveProperty("komponen_biaya");

  await confirmAsSaved(s.documents, rimba, { ...rimba.reviewed!, knb: "26000000" });
  const saved = s.formA5("vendor-rimba-arus");
  expect(saved.status).toBe("CONFIRMED");
  expect(saved.reviewed).toStrictEqual({
    hpb: "3720000000",
    hpj: "210000000",
    knb: "26000000",
    tkdn_barang: "0.28",
    tkdn_jasa: "0.42",
  });
});

it("keeps the printed table when only the five figures are corrected", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  await confirmAsSaved(s.documents, karang, { ...karang.reviewed!, knb: "19000000" });
  expect(s.formA5("vendor-karang-bahari").reviewed).toMatchObject({
    knb: "19000000",
    komponen_biaya: karangTable,
  });
  expect(s.formA5("vendor-karang-bahari").candidate?.komponen_biaya).toEqual(karangTable);
});

function pertaminaSession(catalog = syntheticCatalog()) {
  const runtime = createPertaminaRuntime(catalog, syntheticSheets());
  const application = createTestApplication(runtime);
  const documents = () => runtime.documents.queries.getSnapshot().documents;
  return {
    documents: application.documents.commands,
    procurement: application.procurement.commands,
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

const rowOf = (snapshot: Snapshot, vendorName: string) =>
  snapshot.rows.find((row) => row.vendorName === vendorName) as {
    calculation: { total: string };
  };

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

it("evaluates HEA with the computed HPB and HPJ, or the typed ones without a table", async () => {
  const s = pertaminaSession();
  const a = s.formA5("proc-pertamina-complete", "HEA-001")!;
  await s.documents.saveReview({
    document: a,
    values: {
      ...a.reviewed!,
      komponen_biaya: withLine(a.reviewed!.komponen_biaya!, "services", 0, { foreign: "340" }),
    },
    pairs: [],
  });
  const b = s.formA5("proc-pertamina-complete", "HEA-002")!;
  await s.documents.saveReview({
    document: b,
    values: { ...b.reviewed!, hpb: "1300", hpj: "450" },
    pairs: [],
  });

  const result = s.latestHEA("proc-pertamina-complete");
  expect(evaluated(result, a.id)).toMatchObject({
    hpb: "1000",
    hpj: "500",
    tkdn_barang: "0.5",
    tkdn_jasa: "0.4",
  });
  expect(rowOf(result, "Penyedia A").calculation.total).toBe("1500");
  expect(evaluated(result, b.id)).toMatchObject({ hpb: "1300", hpj: "450" });
  expect(rowOf(result, "Penyedia B").calculation.total).toBe("1750");
});

// Penyedia A prints a sub jumlah Barang Rp1 above its lines, and HPB with it.
function oneRupiahGapCatalog() {
  const catalog = syntheticCatalog();
  const a = catalog.a5[0].candidate;
  const table = a.values.komponen_biaya!;
  a.values.hpb = "1001";
  table.printed.goods.total = "1001";
  table.printed.combined.total = "1401";
  table.printed.offerTotal = "1406";
  a.warnings = [];
  return catalog;
}
it("uses the computed HPB silently when a printed total is Rp1 off", async () => {
  const s = pertaminaSession(oneRupiahGapCatalog());
  const a = s.formA5("proc-pertamina-complete", "HEA-001")!;
  expect(a).toMatchObject({
    status: "CONFIRMED",
    warnings: [],
    candidate: { hpb: "1001" },
    reviewed: { hpb: "1000", hpj: "400", tkdn_barang: "0.5", tkdn_jasa: "0.4" },
  });
  expect(a.reviewed!.komponen_biaya!.printed.goods.total).toBe("1001");

  const result = s.latestHEA("proc-pertamina-complete");
  expect(evaluated(result, a.id)).toMatchObject({ hpb: "1000" });
  expect(rowOf(result, "Penyedia A").calculation.total).toBe("1400");
});

const syntheticA = () => {
  const bytes = new TextEncoder().encode("%PDF-1.7\n% Synthetic A\n%%EOF").buffer;
  return { name: "Penyedia-A.pdf", size: bytes.byteLength, arrayBuffer: async () => bytes };
};

it("keeps the computed HPB on a Form A5 uploaded or imported with a Rp1 gap", async () => {
  const s = pertaminaSession(oneRupiahGapCatalog());
  const vendor = await s.procurement.addVendor("proc-pertamina-new", "Penyedia A");
  const uploaded = await s.documents.upload(
    {
      procurementId: "proc-pertamina-new",
      vendorId: vendor.id,
      kind: "FORM_A5",
      file: syntheticA() as unknown as File,
    },
    () => {},
  );
  expect(uploaded).toMatchObject({ candidate: { hpb: "1001" }, reviewed: { hpb: "1000" } });

  const imported = pertaminaSession(oneRupiahGapCatalog());
  const batchId = await imported.intake.start("proc-pertamina-new", [syntheticA()]);
  const item = () => imported.batches().find((b) => b.id === batchId)!.items[0];
  await vi.waitFor(() => expect(item().phase).toBe("ready"));
  await imported.intake.confirm(batchId, item().id);
  expect(imported.formA5("proc-pertamina-new", "HEA-001")).toMatchObject({
    candidate: { hpb: "1001" },
    reviewed: { hpb: "1000" },
  });
});

// Penyedia A's first Biaya Dalam Negeri was read Rp6 above the print.
function misreadLineCatalog() {
  const catalog = syntheticCatalog();
  const a = catalog.a5[0].candidate;
  a.values.komponen_biaya!.goods[0].domestic = "306";
  a.warnings = [];
  return catalog;
}
const misreadLineWarnings = [
  "Biaya Total Material sintetis: tercetak Rp700, hasil hitung Rp706.",
  "Biaya Dalam Negeri sub jumlah Barang: tercetak Rp500, hasil hitung Rp506.",
  "Biaya Total sub jumlah Barang: tercetak Rp1.000, hasil hitung Rp1.006.",
  "Biaya Dalam Negeri jumlah barang dan jasa: tercetak Rp660, hasil hitung Rp666.",
  "Biaya Total jumlah barang dan jasa: tercetak Rp1.400, hasil hitung Rp1.406.",
  "Jumlah Nilai Penawaran: tercetak Rp1.405, hasil hitung Rp1.411.",
];

it("drops the warnings once a corrected line closes the gap", async () => {
  const s = pertaminaSession(misreadLineCatalog());
  expect(s.formA5("proc-pertamina-complete", "HEA-001")!.warnings).toEqual(misreadLineWarnings);

  const vendor = await s.procurement.addVendor("proc-pertamina-new", "Penyedia A");
  const uploaded = await s.documents.upload(
    {
      procurementId: "proc-pertamina-new",
      vendorId: vendor.id,
      kind: "FORM_A5",
      file: syntheticA() as unknown as File,
    },
    () => {},
  );
  expect(uploaded).toMatchObject({
    status: "REVIEW_REQUIRED",
    acknowledged: false,
    warnings: misreadLineWarnings,
    reviewed: { hpb: "1006" },
  });

  await s.documents.saveReview({
    document: uploaded,
    values: {
      ...uploaded.reviewed!,
      komponen_biaya: withLine(uploaded.reviewed!.komponen_biaya!, "goods", 0, {
        domestic: "300",
      }),
    },
    pairs: [],
  });
  expect(s.formA5("proc-pertamina-new", "HEA-001")).toMatchObject({
    status: "CONFIRMED",
    warnings: [],
    reviewed: { hpb: "1000" },
  });
});

// The standard runtime imports with a separate acknowledgement of warnings.
async function standardImport(subtotalAbove: number) {
  const bytes = new TextEncoder().encode("%PDF-1.7\n% Tabel sintetis\n%%EOF").buffer;
  const table = syntheticCostComponents();
  table.printed.goods.total = String(1000 + subtotalAbove);
  const extraction: A5ExtractionPort = {
    extract: async () => ({
      sha256: createHash("sha256").update(new Uint8Array(bytes)).digest("hex"),
      vendorName: "PT Tabel Sintetis",
      values: {
        hpb: table.printed.goods.total,
        hpj: "400",
        knb: "5",
        tkdn_barang: "0.5",
        tkdn_jasa: "0.4",
        komponen_biaya: table,
      },
      sources: [],
      warnings: [],
    }),
    cancel: () => {},
  };
  const runtime = createLocalRuntime(true, true, extraction);
  const intake = createTestApplication(runtime).intake.commands;
  const file = {
    name: "Tabel-sintetis.pdf",
    size: bytes.byteLength,
    arrayBuffer: async () => bytes,
  };
  const batchId = await intake.start("proc-dermaga", [file]);
  const item = () =>
    runtime.intake.store.getSnapshot().batches.find((b) => b.id === batchId)!.items[0];
  await vi.waitFor(() => expect(item().phase).toBe("ready"));
  const published = () =>
    runtime.documents.queries.getSnapshot().documents.find((d) => d.id === item().documentId);
  return { intake, batchId, item, published };
}

it("holds an imported Form A5 with a total more than Rp5 off until its warning is acknowledged", async () => {
  const s = await standardImport(6);
  await expect(s.intake.confirm(s.batchId, s.item().id)).rejects.toThrow("peringatan");
  s.intake.edit(s.batchId, s.item().id, { acknowledged: true });
  await s.intake.confirm(s.batchId, s.item().id);
  expect(s.published()).toMatchObject({
    status: "CONFIRMED",
    acknowledged: true,
    warnings: ["Biaya Total sub jumlah Barang: tercetak Rp1.006, hasil hitung Rp1.000."],
    reviewed: { hpb: "1000" },
  });

  const silent = await standardImport(5);
  await silent.intake.confirm(silent.batchId, silent.item().id);
  expect(silent.published()).toMatchObject({ status: "CONFIRMED", warnings: [] });
});

it("imports a corrected table but never a changed printed figure", async () => {
  const s = pertaminaSession();
  const batchId = await s.intake.start("proc-pertamina-new", [syntheticA()]);
  const item = () => s.batches().find((b) => b.id === batchId)!.items[0];
  await vi.waitFor(() => expect(item().phase).toBe("ready"));
  const table = item().values.komponen_biaya!;

  s.intake.edit(batchId, item().id, {
    values: { ...item().values, komponen_biaya: withLine(table, "goods", 0, { total: "1" }) },
  });
  await expect(s.intake.confirm(batchId, item().id)).rejects.toThrow(
    "Hanya Biaya Dalam Negeri dan Biaya Luar Negeri",
  );

  s.intake.edit(batchId, item().id, {
    values: { ...item().values, komponen_biaya: withLine(table, "goods", 0, { domestic: "250" }) },
  });
  await s.intake.confirm(batchId, item().id);
  expect(s.formA5("proc-pertamina-new", "HEA-001")?.reviewed).toMatchObject({
    hpb: "950",
    komponen_biaya: { goods: [{ domestic: "250", total: "700" }, {}] },
  });
});

it("imports a new Vendor from a Form A5 that prints a table", async () => {
  const s = pertaminaSession();
  const batchId = await s.intake.start("proc-pertamina-new", [syntheticA()]);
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
  const karang = s.formA5("vendor-karang-bahari");
  await confirmAsSaved(s.documents, karang, { ...karang.reviewed!, tkdn_jasa: "0.35" });
  const confirmed = s.formA5("vendor-karang-bahari");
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
  expect(s.formA5("vendor-karang-bahari")).toMatchObject({
    status: "CONFIRMED",
    revision: confirmed.revision,
  });
});

it("corrects a Komponen Biaya line and computes HPB and HPJ from the table", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  const table = withLine(
    withLine(karang.reviewed!.komponen_biaya!, "goods", 0, { domestic: "567251000" }),
    "services",
    2,
    { foreign: "434432000" },
  );

  await confirmAsSaved(s.documents, karang, { ...karang.reviewed!, komponen_biaya: table });
  const saved = s.formA5("vendor-karang-bahari");
  expect(saved.status).toBe("CONFIRMED");
  expect(saved.warnings).toEqual(expect.arrayContaining(karang.warnings));
  // HPB: 2526485000 − 10000000; HPJ: 1759969000 + 5000000. The printed figures stay.
  expect(saved.reviewed).toMatchObject({
    hpb: "2516485000",
    hpj: "1764969000",
    tkdn_barang: "0.336",
    tkdn_jasa: "0.412",
    komponen_biaya: table,
  });
  expect(saved.reviewed!.komponen_biaya!.printed).toEqual(karangTable.printed);
  expect(saved.candidate).toMatchObject({ hpb: "2526485000", komponen_biaya: karangTable });
  expect(s.events().map((e) => e.summary)).toContain(`Nilai ${karang.name} diperbarui`);
});

it("warns about each printed total more than Rp5 off the computed one, never at Rp5", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  const save = (domestic: string) => {
    const current = s.formA5("vendor-karang-bahari");
    return confirmAsSaved(s.documents, current, {
      ...current.reviewed!,
      komponen_biaya: withLine(karangTable, "goods", 0, { domestic }),
    });
  };

  await save("577251005");
  expect(s.formA5("vendor-karang-bahari")).toMatchObject({
    status: "CONFIRMED",
    warnings: karang.warnings,
    reviewed: { hpb: "2526485005" },
  });

  await save("577251006");
  expect(s.formA5("vendor-karang-bahari")).toMatchObject({
    status: "CONFIRMED",
    acknowledged: true,
    reviewed: { hpb: "2526485006" },
  });
  expect(s.formA5("vendor-karang-bahari").warnings).toEqual([
    ...karang.warnings,
    "Biaya Total Bahan Baku / Material Langsung: tercetak Rp1.566.421.000, hasil hitung Rp1.566.421.006.",
    "Biaya Dalam Negeri sub jumlah Barang: tercetak Rp848.898.960, hasil hitung Rp848.898.966.",
    "Biaya Total sub jumlah Barang: tercetak Rp2.526.485.000, hasil hitung Rp2.526.485.006.",
    "Biaya Dalam Negeri jumlah barang dan jasa: tercetak Rp1.574.006.188, hasil hitung Rp1.574.006.194.",
    "Biaya Total jumlah barang dan jasa: tercetak Rp4.286.454.000, hasil hitung Rp4.286.454.006.",
    "Jumlah Nilai Penawaran: tercetak Rp4.351.454.000, hasil hitung Rp4.351.454.006.",
  ]);
});

it("follows the table for HPB and HPJ and keeps every printed figure of it", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  const printed = karang.reviewed!.komponen_biaya!;
  await confirmAsSaved(s.documents, karang, { ...karang.reviewed!, hpb: "1", hpj: "2" });
  expect(s.formA5("vendor-karang-bahari").reviewed).toMatchObject({
    hpb: "2526485000",
    hpj: "1759969000",
  });

  const current = s.formA5("vendor-karang-bahari");
  for (const komponen_biaya of [
    withLine(printed, "goods", 0, { total: "1" }),
    withLine(printed, "services", 1, { name: "Biaya lain" }),
    { ...printed, goods: printed.goods.slice(1) },
    { ...printed, printed: { ...printed.printed, offerTotal: "1" } },
    undefined,
  ])
    await expect(
      confirmAsSaved(s.documents, current, { ...current.reviewed!, komponen_biaya }),
    ).rejects.toThrow("Hanya Biaya Dalam Negeri dan Biaya Luar Negeri");
  const rimba = s.formA5("vendor-rimba-arus");
  await expect(
    confirmAsSaved(s.documents, rimba, { ...rimba.reviewed!, komponen_biaya: printed }),
  ).rejects.toThrow("Hanya Biaya Dalam Negeri dan Biaya Luar Negeri");
  expect(s.formA5("vendor-karang-bahari").revision).toBe(current.revision);
});

it("rejects a negative Biaya Dalam Negeri or Biaya Luar Negeri", async () => {
  const s = standardSession();
  const karang = s.formA5("vendor-karang-bahari");
  const table = karang.reviewed!.komponen_biaya!;
  for (const change of [{ domestic: "-1" }, { foreign: "-577251000" }])
    await expect(
      confirmAsSaved(s.documents, karang, {
        ...karang.reviewed!,
        komponen_biaya: withLine(table, "goods", 0, change),
      }),
    ).rejects.toThrow("non-negatif");
  expect(s.formA5("vendor-karang-bahari").revision).toBe(karang.revision);
});

it("rejects Form A5 values carrying a field the form does not have", async () => {
  const s = standardSession();
  const rimba = s.formA5("vendor-rimba-arus");
  await expect(
    confirmAsSaved(s.documents, rimba, { ...rimba.reviewed!, vendor_name: "Lain" } as never),
  ).rejects.toThrow();
  expect(s.formA5("vendor-rimba-arus").revision).toBe(rimba.revision);
});
