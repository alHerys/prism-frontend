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
  const runtime = createLocalRuntime(true, false, extraction);
  const intake = createTestApplication(runtime).intake.commands;
  const file = {
    name: "Tabel-sintetis.pdf",
    size: bytes.byteLength,
    arrayBuffer: async () => bytes,
  };
  const batchId = await intake.start("proc-terminal", [file]);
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

it("corrects a Komponen Biaya line and computes HPB and HPJ from the table", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  const table = withLine(
    withLine(borneo.reviewed!.komponen_biaya!, "goods", 0, { domestic: "420000000" }),
    "services",
    2,
    { foreign: "95000000" },
  );

  await confirmAsSaved(s.documents, borneo, { ...borneo.reviewed!, komponen_biaya: table });
  const saved = s.formA5("vendor-borneo");
  expect(saved.status).toBe("CONFIRMED");
  expect(saved.warnings).toEqual(expect.arrayContaining(borneo.warnings));
  // HPB: 1040000000 − 10000000; HPJ: 320000000 + 5000000. The printed figures stay.
  expect(saved.reviewed).toMatchObject({
    hpb: "1030000000",
    hpj: "325000000",
    tkdn_barang: "0.5",
    tkdn_jasa: "0.3",
    komponen_biaya: table,
  });
  expect(saved.reviewed!.komponen_biaya!.printed).toEqual(borneoTable.printed);
  expect(saved.candidate).toMatchObject({ hpb: "1040000000", komponen_biaya: borneoTable });
  expect(s.events().map((e) => e.summary)).toContain(`Nilai ${borneo.name} diperbarui`);
});

it("warns about each printed total more than Rp5 off the computed one, never at Rp5", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  const save = (domestic: string) => {
    const current = s.formA5("vendor-borneo");
    return confirmAsSaved(s.documents, current, {
      ...current.reviewed!,
      komponen_biaya: withLine(borneoTable, "goods", 0, { domestic }),
    });
  };

  await save("430000005");
  expect(s.formA5("vendor-borneo")).toMatchObject({
    status: "CONFIRMED",
    warnings: borneo.warnings,
    reviewed: { hpb: "1040000005" },
  });

  await save("430000006");
  expect(s.formA5("vendor-borneo")).toMatchObject({
    status: "CONFIRMED",
    acknowledged: true,
    reviewed: { hpb: "1040000006" },
  });
  expect(s.formA5("vendor-borneo").warnings).toEqual([
    ...borneo.warnings,
    "Biaya Total Biaya Material Langsung (Bahan Baku): tercetak Rp820.000.000, hasil hitung Rp820.000.006.",
    "Biaya Dalam Negeri sub jumlah Barang: tercetak Rp520.000.000, hasil hitung Rp520.000.006.",
    "Biaya Total sub jumlah Barang: tercetak Rp1.040.000.000, hasil hitung Rp1.040.000.006.",
    "Biaya Dalam Negeri jumlah barang dan jasa: tercetak Rp632.000.000, hasil hitung Rp632.000.006.",
    "Biaya Total jumlah barang dan jasa: tercetak Rp1.360.000.000, hasil hitung Rp1.360.000.006.",
    "Jumlah Nilai Penawaran: tercetak Rp1.378.000.000, hasil hitung Rp1.378.000.006.",
  ]);
});

it("follows the table for HPB and HPJ and keeps every printed figure of it", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  const printed = borneo.reviewed!.komponen_biaya!;
  await confirmAsSaved(s.documents, borneo, { ...borneo.reviewed!, hpb: "1", hpj: "2" });
  expect(s.formA5("vendor-borneo").reviewed).toMatchObject({
    hpb: "1040000000",
    hpj: "320000000",
  });

  const current = s.formA5("vendor-borneo");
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
  const nusa = s.formA5("vendor-nusa");
  await expect(
    confirmAsSaved(s.documents, nusa, { ...nusa.reviewed!, komponen_biaya: printed }),
  ).rejects.toThrow("Hanya Biaya Dalam Negeri dan Biaya Luar Negeri");
  expect(s.formA5("vendor-borneo").revision).toBe(current.revision);
});

it("rejects a negative Biaya Dalam Negeri or Biaya Luar Negeri", async () => {
  const s = standardSession();
  const borneo = s.formA5("vendor-borneo");
  const table = borneo.reviewed!.komponen_biaya!;
  for (const change of [{ domestic: "-1" }, { foreign: "-430000000" }])
    await expect(
      confirmAsSaved(s.documents, borneo, {
        ...borneo.reviewed!,
        komponen_biaya: withLine(table, "goods", 0, change),
      }),
    ).rejects.toThrow("non-negatif");
  expect(s.formA5("vendor-borneo").revision).toBe(borneo.revision);
});

it("rejects Form A5 values carrying a field the form does not have", async () => {
  const s = standardSession();
  const nusa = s.formA5("vendor-nusa");
  await expect(
    confirmAsSaved(s.documents, nusa, { ...nusa.reviewed!, vendor_name: "Lain" } as never),
  ).rejects.toThrow();
  expect(s.formA5("vendor-nusa").revision).toBe(nusa.revision);
});
