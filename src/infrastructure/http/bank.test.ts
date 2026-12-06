import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { bankServerModule } from "./bank";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import type { SpreadsheetSheet } from "../../modules/documents/domain/spreadsheet";
import { fakeStoredFiles } from "./testing/fake-stored-files";

const ACTOR = { account_id: "acc-dewi", name: "Dewi Evaluator" };

const file = (name: string, as = name) => {
  const bytes = new Uint8Array(readFileSync(`public/files/${name}`)).buffer;
  return { name: as, size: bytes.byteLength, arrayBuffer: async () => bytes.slice(0) };
};
const progress = () => undefined;

const error = (status: number, code: string) =>
  Response.json({ error: { code, message: "rejected", issues: [] } }, { status });

interface WireDocument {
  id: string;
  filename: string;
  byte_size: number;
  sha256: string;
  sheet_name: string;
  warnings: string[];
  item_count: number;
  reference_count: number;
  function_name: string | null;
  period: string | null;
  status: "DRAFT" | "CONFIRMED" | "PUBLISHED";
  revision: number;
  acknowledged: boolean;
  uploaded_at: string;
  uploaded_by: typeof ACTOR;
  updated_at: string;
  updated_by: typeof ACTOR;
  confirmed_at: null;
  confirmed_by: null;
  published_at: null;
  published_by: null;
  items: {
    description: string;
    unit: string;
    material: string | null;
    services: string | null;
    location: string;
    checks?: { code: string; reason: string }[];
  }[];
}

const LABEL = { code: "MATERIAL_AMOUNT", reason: "Volume × harga Material ≠ jumlah" };
const ROLE_WARNING = "Berkas ini tampak seperti Rincian Penawaran, bukan OE.";

/**
 * The server's reader, as the browser's OE reader would find the table: it labels the first Item
 * Pekerjaan with a Satuan, warns the sheet, and chooses it over a summary table listed first.
 */
async function serverReading(file: Buffer) {
  const bytes = file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength,
  ) as ArrayBuffer;
  const [sheet] = await OE_PREPARATION.parse(bytes);
  const first = sheet.rows.find((row) => row.kind === "ITEM" && row.unit?.state === "VALUE");
  const chosen: SpreadsheetSheet = {
    ...sheet,
    rows: sheet.rows.map((row) => (row === first ? { ...row, checks: [LABEL] } : row)),
    warnings: [ROLE_WARNING],
  };
  return {
    document_kind: "OE",
    sheet_id: chosen.id,
    sheets: [{ ...sheet, id: "REKAP", name: "REKAP" }, chosen],
  };
}

const procurementReference = {
  id: "oe-proc-1:4",
  source: "PROCUREMENT_OE",
  document_id: "oe-proc-1",
  document_name: "OE Pengecatan.xlsx",
  procurement_id: "proc-1",
  function_name: "HSSE Kalimantan",
  period: "2026",
  description: "Pengecatan tangki timbun",
  unit: "m²",
  volume: "1240.50",
  group: "Pengecatan Tangki",
  material: "60000",
  services: "30000",
  total: "90000",
  location: "OE · 1.1",
};

/** A backend answering as `/api/bank` does, with one OE Pengadaan already confirmed. */
function fakeBackend() {
  const documents: WireDocument[] = [];
  const state = {
    refuse: undefined as Response | undefined,
    refuseReading: undefined as Response | undefined,
    /** Runs as an OE Historis save arrives, before the server takes its stored upload. */
    beforeSave: undefined as (() => void) | undefined,
  };
  let sequence = 0;
  const summaryOf = (d: WireDocument) => {
    const { items, ...rest } = d;
    void items;
    return rest;
  };
  const published = () =>
    documents
      .filter((d) => d.status === "PUBLISHED")
      .flatMap((d) =>
        d.items.map((item, position) => ({
          id: `ref-${d.id}-${position}`,
          source: "HISTORICAL_OE",
          document_id: d.id,
          document_name: d.filename,
          procurement_id: null,
          function_name: d.function_name,
          period: d.period,
          ...item,
          volume: null,
          group: null,
          total: "0",
        })),
      );
  const stored = fakeStoredFiles();
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const part = stored.handle(url, init);
    if (part) return part;
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (url === "/api/bank/historical-documents" && init.method === "POST") state.beforeSave?.();
    const named = body.stored_file ? stored.take(body.stored_file) : undefined;
    if (named instanceof Response) return named;
    if (url === "/api/spreadsheet-readings")
      return state.refuseReading ?? Response.json(await serverReading(named!));
    if (state.refuse && init.method !== undefined && init.method !== "GET") return state.refuse;
    if (url === "/api/bank/historical-documents" && init.method === "POST") {
      // The server takes the table from its reading of the stored upload.
      const reading = await serverReading(named!);
      const sheet = reading.sheets.find((s) => s.id === body.sheet_id) as unknown as {
        name: string;
        warnings: string[];
        rows: {
          kind: string;
          description: string;
          checks?: { code: string; reason: string }[];
          unit?: { state: string; value: string | null };
          unitPrice?: {
            material?: { state: string; value: string | null };
            services?: { state: string; value: string | null };
          };
        }[];
      };
      const value = (a?: { state: string; value: string | null }) =>
        a?.state === "VALUE" ? a.value : null;
      const created: WireDocument = {
        id: `hist-${++sequence}`,
        filename: String(body.filename),
        byte_size: named!.byteLength,
        sha256: "a".repeat(64),
        sheet_name: sheet.name,
        warnings: sheet.warnings,
        item_count: 0,
        reference_count: 0,
        function_name: null,
        period: null,
        status: "DRAFT",
        revision: 1,
        acknowledged: false,
        uploaded_at: "2026-11-24T01:00:00+00:00",
        uploaded_by: ACTOR,
        updated_at: "2026-11-24T01:00:00+00:00",
        updated_by: ACTOR,
        confirmed_at: null,
        confirmed_by: null,
        published_at: null,
        published_by: null,
        items: sheet.rows
          .filter((row) => row.kind === "ITEM" && value(row.unit))
          .map((row, index) => ({
            description: row.description,
            unit: value(row.unit)!,
            material: value(row.unitPrice?.material),
            services: value(row.unitPrice?.services),
            location: `${sheet.name} · ${index + 1}`,
            checks: row.checks ?? [],
          })),
      };
      created.item_count = created.items.length;
      documents.unshift(created);
      return Response.json(created, { status: 201 });
    }
    if (url === "/api/bank/historical-documents")
      return Response.json({ items: documents.map(summaryOf) });
    if (url === "/api/bank/summary") {
      const references = [...published(), procurementReference];
      return Response.json({
        reference_count: references.length,
        units: [...new Set(references.map((r) => r.unit))].sort(),
        documents: { draft: 0, confirmed: 0, published: 0 },
      });
    }
    if (url === "/api/bank/estimate") {
      const words = String(body.description).toLowerCase().split(/\s+/);
      const found = [...published(), procurementReference].filter(
        (r) => r.unit === body.unit && words.every((w) => r.description.toLowerCase().includes(w)),
      );
      if (!found.length)
        return Response.json({
          references: [],
          material_unit_price: null,
          services_unit_price: null,
          unit_price: null,
          material_total: null,
          services_total: null,
          total: null,
        });
      return Response.json({
        references: found,
        material_unit_price: "60000",
        services_unit_price: "30000",
        unit_price: "90000",
        material_total: "600000",
        services_total: "300000",
        total: "900000",
      });
    }
    const path = /^\/api\/bank\/historical-documents\/([^/]+)(?:\/(\w+))?$/.exec(url);
    const document = documents.find((d) => d.id === path?.[1]);
    if (!path || !document) return error(404, "RESOURCE_NOT_FOUND");
    if (!path[2]) return Response.json(document);
    if (body.expected_revision !== document.revision) return error(409, "STALE_REVISION");
    if (path[2] === "metadata") {
      document.function_name = String(body.function_name);
      document.period = String(body.period);
      document.status = "DRAFT";
    } else if (path[2] === "confirmation") {
      document.status = "CONFIRMED";
      document.acknowledged = Boolean(body.acknowledged);
    } else if (path[2] === "publication") {
      if (!document.function_name) return error(422, "METADATA_REQUIRED");
      document.status = "PUBLISHED";
      document.reference_count = document.item_count;
    } else return error(404, "RESOURCE_NOT_FOUND");
    document.revision++;
    return Response.json(document);
  });
  return { documents, request, state, stored };
}

function connect(backend: ReturnType<typeof fakeBackend>) {
  return createServerRuntime({
    client: createHttpClient({ request: backend.request }),
    modules: [bankServerModule()],
  });
}
const calls = (backend: ReturnType<typeof fakeBackend>) =>
  backend.request.mock.calls.map(([url, init]) => `${init.method} ${url}`);
/** The figures of an estimate without a price. */
const NO_PRICE = {
  material_unit_price: null,
  services_unit_price: null,
  unit_price: null,
  material_total: null,
  services_total: null,
  total: null,
};

describe("Bank Data OE on the server", () => {
  it("offers the Drive folder of OE Historis next to the upload", () => {
    expect(connect(fakeBackend()).runtime.historicalPrices.drive).toBeDefined();
  });

  it("takes an OE Historis workbook of up to 50 MiB", () => {
    expect(connect(fakeBackend()).runtime.historicalPrices.gateway.historicalMaxBytes).toBe(
      50 * 1024 * 1024,
    );
  });

  it("reads the XLSX with the server's reader and sends the table it chose as a Draft", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const upload = file("OE-Historis-2025.xlsx");
    const labels: string[] = [];
    const draft = await runtime.historicalPrices.gateway.uploadHistorical(upload, (label) =>
      labels.push(label),
    );
    expect(labels).toContain("Membaca berkas");
    const posted = backend.request.mock.calls.filter(([, i]) => i.method === "POST");
    expect(posted.map(([url]) => url)).toEqual([
      "/api/stored-files",
      "/api/spreadsheet-readings",
      "/api/bank/historical-documents",
    ]);
    const asked = JSON.parse(String(posted[1][1].body)) as Record<string, unknown>;
    expect(asked).toEqual({
      filename: "OE-Historis-2025.xlsx",
      stored_file: { id: expect.any(String), sha256: expect.any(String) },
      role: "OE",
    });
    const kept = backend.stored.fileOf((asked.stored_file as { id: string }).id)!;
    expect(kept.byteLength).toBe(upload.size);
    const sent = JSON.parse(String(posted[2][1].body)) as Record<string, unknown>;
    // The same stored upload is named again with the table the reader chose; neither the file
    // nor the table is sent.
    const reading = await serverReading(kept);
    expect(sent).toEqual({
      filename: "OE-Historis-2025.xlsx",
      stored_file: asked.stored_file,
      sheet_id: reading.sheets[1].id,
    });
    expect(draft.warnings).toEqual([ROLE_WARNING]);
    expect(draft.historicalItems?.[0].checks).toEqual([LABEL.reason]);
    expect(draft.historicalItems?.[1].checks).toBeUndefined();
    expect(draft).toMatchObject({
      id: "hist-1",
      kind: "HISTORICAL_OE",
      procurementId: "",
      status: "REVIEW_REQUIRED",
      published: false,
      revision: 1,
    });
    expect(draft.historicalItems?.find((item) => item.description === "Galian tanah")).toEqual(
      expect.objectContaining({ unit: "m³", service: "98000" }),
    );
    expect(draft.historicalItems?.some((item) => item.material && !item.service)).toBe(true);
    const shown = runtime.historicalPrices.queries.getSnapshot();
    expect(shown.documents.map((d) => d.id)).toEqual(["hist-1"]);
    expect(shown.referenceCount).toBe(1);
  });

  it("keeps the OE Historis after the page is reloaded, asking again only for what changed", async () => {
    const backend = fakeBackend();
    const first = connect(backend);
    await first.reload();
    const draft = await first.runtime.historicalPrices.gateway.uploadHistorical(
      file("OE-Historis-2024.xlsx"),
      progress,
    );
    const again = connect(backend);
    await again.reload();
    await again.reload();
    const loaded = again.runtime.historicalPrices.queries.getSnapshot().documents;
    expect(loaded.map((d) => [d.id, d.name, d.revision])).toEqual([
      [draft.id, "OE-Historis-2024.xlsx", 1],
    ]);
    expect(loaded[0].historicalItems).toEqual(draft.historicalItems);
    expect(
      calls(backend).filter((c) => c === `GET /api/bank/historical-documents/${draft.id}`),
    ).toHaveLength(1);
  });

  it("sends the file again once when the server swept it between reading and saving", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    let swept = false;
    backend.state.beforeSave = () => {
      if (swept) return;
      swept = true;
      for (const { id } of backend.stored.files()) backend.stored.sweep(id);
    };
    const draft = await runtime.historicalPrices.gateway.uploadHistorical(
      file("OE-Historis-2025.xlsx"),
      progress,
    );
    expect(draft).toMatchObject({ id: "hist-1", kind: "HISTORICAL_OE" });
    const saves = backend.request.mock.calls
      .filter(([url, i]) => url === "/api/bank/historical-documents" && i.method === "POST")
      .map(([, i]) => JSON.parse(String(i.body)) as { stored_file: { id: string } });
    expect(saves).toHaveLength(2);
    expect(saves[1].stored_file.id).not.toBe(saves[0].stored_file.id);
  });

  it("sets Fungsi and periode, confirms and publishes with the server's revision", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    const draft = await gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress);
    await expect(gateway.publishHistory(draft.id, draft.revision)).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
      message: "Lengkapi fungsi/periode dan konfirmasi dokumen.",
    });
    await expect(
      gateway.setHistoricalMetadata(draft.id, { functionName: "", period: "2025" }, 1),
    ).rejects.toThrow("Pilih Fungsi.");
    await expect(
      gateway.setHistoricalMetadata(draft.id, { functionName: "HSSE Kalimantan", period: "25" }, 1),
    ).rejects.toThrow("Periode harus berupa tahun empat digit.");
    // The page's own checks refuse before anything is sent.
    expect(
      calls(backend).filter(
        (c) => (c.startsWith("PUT") && !c.includes("/stored-files/")) || c.endsWith("/publication"),
      ),
    ).toEqual([]);
    const saved = await gateway.setHistoricalMetadata(
      draft.id,
      { functionName: "hsse kalimantan", period: "2025" },
      1,
    );
    expect(saved).toMatchObject({ functionName: "HSSE Kalimantan", period: "2025", revision: 2 });
    const [, init] = backend.request.mock.calls.find(
      ([url, i]) => i.method === "PUT" && url.endsWith("/metadata"),
    )!;
    expect(JSON.parse(String(init.body))).toEqual({
      expected_revision: 1,
      function_name: "HSSE Kalimantan",
      period: "2025",
    });
    const confirmed = await gateway.confirmHistorical(draft.id, 2, true);
    expect(confirmed).toMatchObject({ status: "CONFIRMED", published: false, revision: 3 });
    const published = await gateway.publishHistory(draft.id, 3);
    expect(published).toMatchObject({ status: "CONFIRMED", published: true, revision: 4 });
    const shown = runtime.historicalPrices.queries.getSnapshot();
    expect(shown.referenceCount).toBe(draft.historicalItems!.length + 1);
    expect(shown.units).toContain("m³");
  });

  it("tells a refused command in the words of the mock runtime", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    const draft = await gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress);
    backend.state.refuse = error(409, "ALREADY_IN_BANK");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({ code: "DUPLICATE", message: "Sudah ada di Bank Data OE." });
    backend.state.refuse = undefined;
    // Another computer saved first: the page says so and shows the newer revision.
    backend.documents[0].revision = 5;
    await expect(
      gateway.setHistoricalMetadata(
        draft.id,
        { functionName: "HSSE Kalimantan", period: "2025" },
        1,
      ),
    ).rejects.toMatchObject({
      code: "STALE_REVISION",
      message: "Data telah berubah. Buka kembali versi terbaru.",
    });
    expect(runtime.historicalPrices.queries.getSnapshot().documents[0].revision).toBe(5);
    backend.state.refuse = error(422, "METADATA_REQUIRED");
    await expect(gateway.confirmHistorical(draft.id, 5, true)).rejects.toMatchObject({
      message: "Lengkapi fungsi/periode dan konfirmasi dokumen.",
    });
    await expect(
      gateway.uploadHistorical({ ...file("OE-Historis-2025.xlsx"), name: "OE.pdf" }, progress),
    ).rejects.toThrow("Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 50 MiB.");
  });

  it("tells a stored upload refused at reading or saving in the page's words", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    backend.state.refuseReading = error(409, "STORED_FILE_MISMATCH");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({
      code: "SPREADSHEET_NOT_READ",
      message: "Berkas belum terkirim utuh. Coba lagi.",
    });
    backend.state.refuseReading = undefined;
    backend.state.refuse = error(409, "STORED_FILE_MISMATCH");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({ message: "Berkas belum terkirim utuh. Coba lagi." });
    backend.state.refuse = error(422, "SHEET_NOT_IN_READING");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({
      message: "Tabel yang dipilih tidak ditemukan. Unggah kembali berkasnya.",
    });
  });

  it("sends an .xlsm or .xls OE Historis to the server's reader too", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    await gateway.uploadHistorical(file("OE-Historis-2024.xlsx", "OE Lama.XLS"), progress);
    await gateway.uploadHistorical(file("OE-Historis-2025.xlsx", "OE Makro.xlsm"), progress);
    const names = backend.request.mock.calls
      .filter(([url]) => url === "/api/bank/historical-documents")
      .filter(([, init]) => init.method === "POST")
      .map(([, init]) => (JSON.parse(String(init.body)) as { filename: string }).filename);
    expect(names).toEqual(["OE Lama.XLS", "OE Makro.xlsm"]);
  });

  it("keeps nothing when the server cannot read the file, and may read it again", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    backend.state.refuseReading = error(503, "SPREADSHEET_NOT_READ");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({ code: "SPREADSHEET_NOT_READ", message: "Berkas belum bisa dibaca." });
    backend.state.refuseReading = error(503, "SPREADSHEET_READING_DISABLED");
    await expect(
      gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress),
    ).rejects.toMatchObject({ message: "Pembacaan berkas sedang tidak tersedia." });
    backend.state.refuseReading = Response.json({
      document_kind: "NOT_INPUT",
      sheet_id: null,
      sheets: [],
    });
    await expect(gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress)).rejects.toThrow(
      "Tabel rincian tidak ditemukan di berkas ini.",
    );
    expect(calls(backend)).not.toContain("POST /api/bank/historical-documents");
    backend.state.refuseReading = undefined;
    // Coba lagi: the same file again.
    await gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress);
    expect(runtime.historicalPrices.queries.getSnapshot().documents).toHaveLength(1);
  });

  it("estimates on the server, OE Pengadaan included, and opens each source", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    const outcome = await gateway.estimate({
      description: "pengecatan TANGKI",
      unit: "m²",
      quantity: "10",
    });
    const [, init] = backend.request.mock.calls.find(([url]) => url === "/api/bank/estimate")!;
    expect(JSON.parse(String(init.body))).toEqual({
      description: "pengecatan TANGKI",
      unit: "m²",
      quantity: "10",
      use_similar: false,
    });
    // A server that sends no Acuan Mirip leaves none.
    expect(outcome).toMatchObject({ similarCandidates: [], similarUnavailable: false });
    const estimate = outcome.estimate!;
    expect(estimate).not.toHaveProperty("similarIds");
    expect(estimate).toMatchObject({
      referenceIds: ["oe-proc-1:4"],
      material: "60000",
      service: "30000",
      unitPrice: "90000",
      totalMaterial: "600000",
      totalService: "300000",
      total: "900000",
    });
    const shown = runtime.historicalPrices.queries.getSnapshot();
    expect(shown.estimates[0].id).toBe(estimate.id);
    expect(shown.historicalItems).toEqual([
      expect.objectContaining({
        id: "oe-proc-1:4",
        documentId: "oe-proc-1",
        documentName: "OE Pengecatan.xlsx",
        functionName: "HSSE Kalimantan",
        period: "2026",
        unit: "m²",
        volume: "1240.50",
        group: "Pengecatan Tangki",
        material: "60000",
        service: "30000",
      }),
    ]);
    await expect(
      gateway.estimate({ description: "galian", unit: "m²", quantity: "1" }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_DATA" });
    await expect(
      gateway.estimate({ description: " ", unit: "m²", quantity: "1" }),
    ).rejects.toThrow();

    const draft = await gateway.uploadHistorical(file("OE-Historis-2026.xlsx"), progress);
    expect(runtime.processing.availableSources()).toContainEqual({
      id: draft.id,
      name: "OE-Historis-2026.xlsx",
      path: `/api/bank/historical-documents/${draft.id}/content`,
      kind: "HISTORICAL_OE",
    });
  });

  it("asks for the Acuan Mirip with use_similar and reads what the server found by meaning", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const valve = (id: string, description: string, similar: boolean) => ({
      ...procurementReference,
      id,
      description,
      unit: "bh",
      volume: null,
      group: null,
      material: "2500000",
      services: "150000",
      total: "2650000",
      similar,
    });
    const word = { ...valve("oe-proc-1:6", "Katup gerbang 6 inci", false), material: "2300000" };
    // Acuan Mirip, used or not, come marked similar.
    const near = [
      valve("oe-proc-1:7", "Gate valve 150# diameter 6 inci", true),
      valve("oe-proc-1:8", "Gate valve ANSI 150 flanged dia. 6 inci", true),
    ];
    const none = {
      material_unit_price: null,
      services_unit_price: null,
      unit_price: null,
      material_total: null,
      services_total: null,
      total: null,
    };
    const priced = {
      material_unit_price: "2500000",
      services_unit_price: "150000",
      unit_price: "2650000",
      material_total: "5000000",
      services_total: "300000",
      total: "5300000",
    };
    const serve = backend.request.getMockImplementation()!;
    backend.request.mockImplementation(async (url, init) => {
      if (url !== "/api/bank/estimate") return serve(url, init);
      const body = JSON.parse(String(init.body)) as { description: string; use_similar: boolean };
      if (body.description === "katup gerbang 6 inci")
        return Response.json(
          body.use_similar
            ? {
                references: near,
                similar_candidates: [],
                similar_unavailable: false,
                ...priced,
              }
            : {
                references: [],
                similar_candidates: near,
                similar_unavailable: false,
                ...none,
              },
        );
      if (body.description === "katup gerbang")
        return Response.json({
          references: body.use_similar ? [word, ...near] : [word],
          similar_candidates: body.use_similar ? [] : near,
          similar_unavailable: false,
          ...priced,
        });
      return Response.json({
        references: [],
        similar_candidates: [],
        similar_unavailable: true,
        ...none,
      });
    });
    const gateway = runtime.historicalPrices.gateway;
    const estimates = () => runtime.historicalPrices.queries.getSnapshot().estimates;
    const asked = () =>
      backend.request.mock.calls
        .filter(([url]) => url === "/api/bank/estimate")
        .map(([, init]) => JSON.parse(String(init.body)) as unknown);
    const request = { description: "katup gerbang 6 inci", unit: "bh", quantity: "2" };

    // The words found nothing: the Acuan Mirip come unused, without a price, and nothing is kept.
    const found = await gateway.estimate(request);
    expect(found).toEqual({
      similarCandidates: [
        expect.objectContaining({
          id: "oe-proc-1:7",
          description: "Gate valve 150# diameter 6 inci",
        }),
        expect.objectContaining({ id: "oe-proc-1:8", unit: "bh", material: "2500000" }),
      ],
      similarUnavailable: false,
    });
    expect(estimates()).toEqual([]);

    // "Pakai acuan mirip": they are in the price, and the result keeps which they are.
    const used = await gateway.estimate({ ...request, useSimilar: true });
    expect(used.similarCandidates).toEqual([]);
    expect(used.estimate).toMatchObject({
      referenceIds: ["oe-proc-1:7", "oe-proc-1:8"],
      similarIds: ["oe-proc-1:7", "oe-proc-1:8"],
      unitPrice: "2650000",
      total: "5300000",
    });
    expect(estimates()[0]).toEqual(used.estimate);

    // Found by words too: only the Acuan Mirip are marked.
    const both = await gateway.estimate({ ...request, description: "katup gerbang" });
    expect(both.estimate).not.toHaveProperty("similarIds");
    expect(both.similarCandidates.map((r) => r.id)).toEqual(["oe-proc-1:7", "oe-proc-1:8"]);
    const all = await gateway.estimate({
      ...request,
      description: "katup gerbang",
      useSimilar: true,
    });
    expect(all.estimate).toMatchObject({
      referenceIds: ["oe-proc-1:6", "oe-proc-1:7", "oe-proc-1:8"],
      similarIds: ["oe-proc-1:7", "oe-proc-1:8"],
    });

    // The search by meaning failed and the words found nothing: said, not refused.
    await expect(
      gateway.estimate({ description: "genset", unit: "unit", quantity: "1" }),
    ).resolves.toEqual({ similarCandidates: [], similarUnavailable: true });
    expect(asked()).toEqual([
      { ...request, use_similar: false },
      { ...request, use_similar: true },
      { ...request, description: "katup gerbang", use_similar: false },
      { ...request, description: "katup gerbang", use_similar: true },
      { description: "genset", unit: "unit", quantity: "1", use_similar: false },
    ]);
  });

  it("reads a published OE Historis from the list alone and a blank uraian as printed", async () => {
    const backend = fakeBackend();
    const first = connect(backend);
    await first.reload();
    const draft = await first.runtime.historicalPrices.gateway.uploadHistorical(
      file("OE-Historis-2025.xlsx"),
      progress,
    );
    backend.documents[0].items[0].description = "";
    backend.documents[0].revision = 2;
    const again = connect(backend);
    await again.reload();
    expect(again.runtime.historicalPrices.queries.getSnapshot().documents[0]).toMatchObject({
      revision: 2,
      historicalItems: expect.arrayContaining([expect.objectContaining({ description: "" })]),
    });
    backend.documents[0].status = "PUBLISHED";
    backend.documents[0].revision = 3;
    backend.request.mockClear();
    await again.reload();
    expect(calls(backend)).not.toContain(`GET /api/bank/historical-documents/${draft.id}`);
    expect(again.runtime.historicalPrices.queries.getSnapshot().documents[0]).toMatchObject({
      published: true,
      revision: 3,
    });
  });

  it("prices OE Workspace Items with the server's Bantuan Estimasi, asking once per uraian", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.historicalPrices.gateway;
    const asked = () =>
      backend.request.mock.calls
        .filter(([url]) => url === "/api/bank/estimate")
        .map(([, init]) => JSON.parse(String(init.body)) as Record<string, string>);
    const paint = { description: "pengecatan tangki", unit: "m²" };
    const dig = { description: "galian", unit: "m³" };
    const aids = await gateway.unitPriceAids([paint, dig, paint]);
    expect(aids[0]).toEqual({
      references: [expect.objectContaining({ id: "oe-proc-1:4" })],
      price: { material: "60000", service: "30000" },
    });
    expect(aids[1]).toEqual({ references: [] });
    expect(aids[2]).toBe(aids[0]);
    expect(asked()).toEqual([
      { ...paint, quantity: "1", use_similar: false },
      { ...dig, quantity: "1", use_similar: false },
    ]);
    // Known Bantuan Estimasi are not asked again, and nothing joins the Kalkulator's results.
    await gateway.unitPriceAids([dig, paint]);
    expect(asked()).toHaveLength(2);
    expect(runtime.historicalPrices.queries.getSnapshot().estimates).toEqual([]);

    // A new OE Historis in Bank Data OE: every Bantuan Estimasi is asked again.
    const draft = await gateway.uploadHistorical(file("OE-Historis-2025.xlsx"), progress);
    await gateway.setHistoricalMetadata(
      draft.id,
      { functionName: "HSSE Kalimantan", period: "2025" },
      1,
    );
    await gateway.confirmHistorical(draft.id, 2, true);
    await gateway.publishHistory(draft.id, 3);
    const [again] = await gateway.unitPriceAids([paint]);
    expect(asked()).toHaveLength(3);
    // Each reference brings its Volume and Kelompok; one the server has none for leaves them out.
    const historical = again.references.find((r) => r.documentId === draft.id)!;
    expect(historical.description).toBe("Pengecatan tangki");
    expect(historical).not.toHaveProperty("volume");
    expect(historical).not.toHaveProperty("group");
    expect(again.references.find((r) => r.id === "oe-proc-1:4")).toMatchObject({
      volume: "1240.50",
      group: "Pengecatan Tangki",
    });
  });

  it("asks an OE Workspace Item's Bantuan Estimasi with or without its Acuan Mirip, each kept apart", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const near = ["oe-proc-1:7", "oe-proc-1:8"].map((id) => ({
      ...procurementReference,
      id,
      description: "Gate valve 150# diameter 6 inci",
      unit: "bh",
      material: "2500000",
      services: "150000",
      total: "2650000",
      similar: true,
    }));
    const serve = backend.request.getMockImplementation()!;
    backend.request.mockImplementation(async (url, init) => {
      if (url !== "/api/bank/estimate") return serve(url, init);
      const body = JSON.parse(String(init.body)) as { description: string; use_similar: boolean };
      if (body.description === "genset")
        return Response.json({ references: [], similar_unavailable: true, ...NO_PRICE });
      return Response.json(
        body.use_similar
          ? {
              references: near,
              similar_candidates: [],
              similar_unavailable: false,
              material_unit_price: "2500000",
              services_unit_price: "150000",
              unit_price: "2650000",
              material_total: "2500000",
              services_total: "150000",
              total: "2650000",
            }
          : { references: [], similar_candidates: near, similar_unavailable: false, ...NO_PRICE },
      );
    });
    const asked = () =>
      backend.request.mock.calls
        .filter(([url]) => url === "/api/bank/estimate")
        .map(([, init]) => JSON.parse(String(init.body)) as unknown);
    const valve = { description: "katup gerbang 6 inci", unit: "bh" };
    const gateway = runtime.historicalPrices.gateway;

    // Before Pakai acuan mirip: no price, the Acuan Mirip found.
    const [before] = await gateway.unitPriceAids([valve]);
    expect(before).toEqual({
      references: [],
      similarCandidates: [
        expect.objectContaining({ id: "oe-proc-1:7", unit: "bh", material: "2500000" }),
        expect.objectContaining({ id: "oe-proc-1:8" }),
      ],
    });
    // After: priced with them, marked; known apart from the one before.
    const [after] = await gateway.unitPriceAids([{ ...valve, useSimilar: true }]);
    expect(after).toEqual({
      references: [
        expect.objectContaining({ id: "oe-proc-1:7" }),
        expect.objectContaining({ id: "oe-proc-1:8" }),
      ],
      similarIds: ["oe-proc-1:7", "oe-proc-1:8"],
      price: { material: "2500000", service: "150000" },
    });
    await gateway.unitPriceAids([valve, { ...valve, useSimilar: true }]);
    expect(asked()).toEqual([
      { ...valve, quantity: "1", use_similar: false },
      { ...valve, quantity: "1", use_similar: true },
    ]);
    // The search by meaning failed: said, and asked again next time rather than kept.
    const genset = { description: "genset", unit: "unit" };
    expect(await gateway.unitPriceAids([genset])).toEqual([
      { references: [], similarUnavailable: true },
    ]);
    await gateway.unitPriceAids([genset]);
    expect(asked()).toHaveLength(4);
  });

  it("asks at most four Bantuan Estimasi at once, and again after a failure", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const serve = backend.request.getMockImplementation()!;
    let open = 0;
    let most = 0;
    backend.request.mockImplementation(async (url, init) => {
      if (url !== "/api/bank/estimate") return serve(url, init);
      open++;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open--;
      return serve(url, init);
    });
    const requests = Array.from({ length: 10 }, (_, i) => ({
      description: `pekerjaan ${i}`,
      unit: "Ls",
    }));
    expect(await runtime.historicalPrices.gateway.unitPriceAids(requests)).toHaveLength(10);
    expect(most).toBe(4);

    backend.state.refuse = error(500, "INTERNAL_ERROR");
    const broken = { description: "baru", unit: "Ls" };
    await expect(runtime.historicalPrices.gateway.unitPriceAids([broken])).rejects.toThrow();
    backend.state.refuse = undefined;
    await expect(runtime.historicalPrices.gateway.unitPriceAids([broken])).resolves.toEqual([
      { references: [] },
    ]);
  });
});
