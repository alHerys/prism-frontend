import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHistoricalFolderUseCases } from "../../modules/historical-prices/application/historical-folder-use-cases";
import { historicalFolderPreview } from "../../modules/historical-prices/domain/historical-folder";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { bankServerModule } from "./bank";
import { OE_PREPARATION } from "../local/documents/owner-estimate";

const ACTOR = { account_id: "acc-dewi", name: "Dewi Evaluator" };
const LINK = "https://drive.google.com/drive/folders/folder-oe";
const FOLDER = { id: "folder-oe", name: "OE Historis Fiktif", url: LINK };
const STORED = {
  2023: "11111111-1111-4111-8111-111111111111",
  2024: "22222222-2222-4222-8222-222222222222",
  2025: "33333333-3333-4333-8333-333333333333",
};

const bytesOf = (name: string) => new Uint8Array(readFileSync(`public/files/${name}`));
const hashOf = (name: string) => createHash("sha256").update(bytesOf(name)).digest("hex");
const KEPT: Record<string, string> = {
  [STORED[2023]]: "OE-Historis-2023.xlsx",
  [STORED[2024]]: "OE-Historis-2024.xlsx",
};

/** The reading the folder check kept for a file: its table, chosen over a summary listed first. */
async function keptReading(storedId: string) {
  const bytes = bytesOf(KEPT[storedId]);
  const [sheet] = await OE_PREPARATION.parse(bytes.buffer.slice(0));
  return {
    document_kind: "OE",
    sheet_id: sheet.id,
    sheets: [{ ...sheet, id: "REKAP", name: "REKAP" }, sheet],
  };
}

const wireFile = (overrides: { id: string; name: string } & Record<string, unknown>) => ({
  format: "XLSX",
  byte_size: 100,
  version: "1",
  vendor_name: null,
  problem: null,
  already_present: false,
  source_url: null,
  role: "OE",
  ...overrides,
});
const FILES = [
  wireFile({
    id: "d-2023",
    name: "OE-Historis-2023",
    format: "GOOGLE_SHEET",
    source_url: `/api/drive/files/${STORED[2023]}/content`,
  }),
  wireFile({
    id: "d-2024",
    name: "OE-Historis-2024.xlsx",
    source_url: `/api/drive/files/${STORED[2024]}/content`,
  }),
  wireFile({
    id: "d-2025",
    name: "OE-Historis-2025.xlsx",
    already_present: true,
    source_url: `/api/drive/files/${STORED[2025]}/content`,
  }),
  wireFile({
    id: "d-pdf",
    name: "Catatan-rapat.pdf",
    format: "PDF",
    role: "OTHER",
    problem: "NOT_INPUT",
  }),
  wireFile({ id: "d-sub", name: "Arsip", format: "FOLDER", role: "OTHER", problem: "SUBFOLDER" }),
];

const error = (status: number, code: string) =>
  Response.json({ error: { code, message: "refused", issues: [] } }, { status });

const draftOf = (id: string, filename: string, functionName: string | null) => ({
  id,
  filename,
  byte_size: 100,
  sha256: "b".repeat(64),
  sheet_name: "RAB",
  warnings: [],
  item_count: 1,
  reference_count: 0,
  function_name: functionName,
  period: null,
  status: "DRAFT",
  revision: 1,
  acknowledged: false,
  uploaded_at: "2026-11-28T01:00:00+00:00",
  uploaded_by: ACTOR,
  updated_at: "2026-11-28T01:00:00+00:00",
  updated_by: ACTOR,
  confirmed_at: null,
  confirmed_by: null,
  published_at: null,
  published_by: null,
});

/** A pretend PRISM backend for `/api/bank`: a folder check that runs for `steps` reads. */
function backend({
  steps = 2,
  refuseTake,
  refuseReading,
}: {
  steps?: number;
  refuseTake?: () => Response | undefined;
  refuseReading?: () => Response | undefined;
} = {}) {
  const documents: ReturnType<typeof draftOf>[] = [];
  const takes: { check_id: string; files: { id: string; sha256: string; sheet: unknown }[] }[] = [];
  const readings: Record<string, unknown>[] = [];
  let checks = 0;
  let polls = 0;
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? "GET";
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (url === "/api/bank/historical-documents") return Response.json({ items: documents });
    if (url === "/api/spreadsheet-readings" && method === "POST") {
      readings.push(body);
      const refused = refuseReading?.();
      if (refused) return refused;
      const kept = body.drive_file as { id: string; sha256: string } | undefined;
      if (!kept || !KEPT[kept.id] || kept.sha256 !== hashOf(KEPT[kept.id]))
        return error(409, "DRIVE_FILE_MISMATCH");
      return Response.json(await keptReading(kept.id));
    }
    if (url === "/api/bank/summary")
      return Response.json({
        reference_count: 0,
        units: [],
        documents: { draft: 0, confirmed: 0, published: 0 },
      });
    if (url === "/api/bank/drive/checks" && method === "POST") {
      if (body.link !== LINK)
        return Response.json({ status: "FAILED", error_code: "NOT_A_DRIVE_LINK" }, { status: 202 });
      polls = 0;
      return Response.json(
        { status: "RUNNING", check_id: `check-${++checks}`, progress: { read: 0, total: steps } },
        { status: 202 },
      );
    }
    const check = /^\/api\/bank\/drive\/checks\/([^/]+)$/.exec(url);
    if (check && method === "DELETE") return new Response(null, { status: 204 });
    if (check) {
      polls += 1;
      if (polls < steps)
        return Response.json({
          status: "RUNNING",
          check_id: check[1],
          progress: { read: polls, total: steps },
        });
      return Response.json({ status: "READY", check_id: check[1], folder: FOLDER, files: FILES });
    }
    if (url === "/api/bank/drive/takes" && method === "POST") {
      takes.push(body as (typeof takes)[number]);
      const refused = refuseTake?.();
      if (refused) return refused;
      const taken = (body.files as { id: string }[]).map((file, index) =>
        draftOf(
          `hist-${documents.length + index + 1}`,
          `${String(FILES.find((f) => f.id === file.id)?.name).replace(/\.xlsx$/, "")}.xlsx`,
          file.id === "d-2023" ? "Supply & Distribution Kalimantan" : null,
        ),
      );
      documents.unshift(...taken);
      return Response.json({ items: taken }, { status: 201 });
    }
    const detail = /^\/api\/bank\/historical-documents\/([^/]+)$/.exec(url);
    const found = documents.find((d) => d.id === detail?.[1]);
    if (found)
      return Response.json({
        ...found,
        items: [
          {
            description: "Galian tanah",
            unit: "m³",
            material: null,
            services: "98000",
            location: "RAB · 1",
          },
        ],
      });
    return error(404, "RESOURCE_NOT_FOUND");
  });
  const client = createHttpClient({ request });
  const files = vi.fn(async (url: string) => {
    if (url === `/api/drive/files/${STORED[2023]}/content`)
      return new Response(bytesOf("OE-Historis-2023.xlsx"));
    if (url === `/api/drive/files/${STORED[2024]}/content`)
      return new Response(bytesOf("OE-Historis-2024.xlsx"));
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", files);
  const calls = () => request.mock.calls.map(([url, init]) => `${init.method ?? "GET"} ${url}`);
  return { client, request, files, takes, readings, documents, calls };
}

function connect(server: ReturnType<typeof backend>) {
  const { runtime, reload } = createServerRuntime({
    client: server.client,
    modules: [bankServerModule("/api", { pollInterval: 1 })],
  });
  const drive = runtime.historicalPrices.drive;
  if (!drive) throw new Error("No Drive folder of OE Historis");
  return { runtime, reload, folder: createHistoricalFolderUseCases(drive) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Drive folder of OE Historis on the server", () => {
  it("checks the folder on the server, reporting progress, and previews it as the mock does", async () => {
    const server = backend({ steps: 3 });
    const { folder } = connect(server);
    const seen: unknown[] = [];
    folder.subscribe(() => {
      const state = folder.getSnapshot();
      if (state.phase === "checking" && state.progress) seen.push(state.progress);
    });
    folder.edit(LINK);
    await folder.check();
    const state = folder.getSnapshot();
    expect(state.phase).toBe("ready");
    if (state.phase !== "ready") return;
    expect(seen).toEqual([
      { read: 0, total: 3 },
      { read: 1, total: 3 },
      { read: 2, total: 3 },
    ]);
    const preview = historicalFolderPreview(state.check.files);
    expect(preview.oes.map((f) => [f.name, f.alreadyPresent])).toEqual([
      ["OE-Historis-2023", false],
      ["OE-Historis-2024.xlsx", false],
      ["OE-Historis-2025.xlsx", true],
    ]);
    expect(preview.unused.map((u) => [u.file.name, u.reason])).toEqual([
      ["Catatan-rapat.pdf", "NOT_INPUT"],
      ["Arsip", "SUBFOLDER"],
    ]);
    expect(server.calls()).toEqual([
      "POST /api/bank/drive/checks",
      "GET /api/bank/drive/checks/check-1",
      "GET /api/bank/drive/checks/check-1",
      "GET /api/bank/drive/checks/check-1",
    ]);
    // Nothing is kept of the link: only the pasted text goes out, once.
    const [, init] = server.request.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({ link: LINK });
  });

  it("passes a refused link on with its error code", async () => {
    const { folder } = connect(backend());
    folder.edit("https://example.com/bukan-drive");
    await folder.check();
    expect(folder.getSnapshot()).toMatchObject({ phase: "failed", error: "NOT_A_DRIVE_LINK" });
  });

  it("stops the check on the server when Batal is pressed", async () => {
    const server = backend({ steps: 50 });
    const { folder } = connect(server);
    folder.edit(LINK);
    const checking = folder.check();
    await vi.waitFor(() => expect(server.calls()).toContain("GET /api/bank/drive/checks/check-1"));
    folder.cancel();
    await checking;
    expect(folder.getSnapshot()).toEqual({ link: LINK, phase: "idle" });
    await vi.waitFor(() =>
      expect(server.calls()).toContain("DELETE /api/bank/drive/checks/check-1"),
    );
  });

  it("opens the kept reading of each OE taken and sends them all in one pengambilan", async () => {
    const server = backend();
    const { folder, runtime, reload } = connect(server);
    await reload();
    folder.edit(LINK);
    await folder.check();
    const records = await folder.take();
    expect(server.files.mock.calls.map(([url]) => url)).toEqual([
      `/api/drive/files/${STORED[2023]}/content`,
      `/api/drive/files/${STORED[2024]}/content`,
    ]);
    // Each file is named, not sent: the server opens the reading its check kept.
    // Read at the same time, so in any order.
    const named = (reading: Record<string, unknown>) => String(reading.filename);
    expect(server.readings.sort((a, b) => named(a).localeCompare(named(b)))).toEqual([
      {
        filename: "OE-Historis-2023.xlsx",
        drive_file: { id: STORED[2023], sha256: hashOf("OE-Historis-2023.xlsx") },
        role: "OE",
      },
      {
        filename: "OE-Historis-2024.xlsx",
        drive_file: { id: STORED[2024], sha256: hashOf("OE-Historis-2024.xlsx") },
        role: "OE",
      },
    ]);
    expect(server.takes).toHaveLength(1);
    const [sent] = server.takes;
    expect(sent.check_id).toBe("check-1");
    expect(sent.files.map((f) => [f.id, f.sha256])).toEqual([
      ["d-2023", hashOf("OE-Historis-2023.xlsx")],
      ["d-2024", hashOf("OE-Historis-2024.xlsx")],
    ]);
    expect(sent.files[0].sheet).toEqual((await keptReading(STORED[2023])).sheets[1]);
    expect(records?.map((r) => [r.name, r.status, r.functionName])).toEqual([
      ["OE-Historis-2023.xlsx", "REVIEW_REQUIRED", "Supply & Distribution Kalimantan"],
      ["OE-Historis-2024.xlsx", "REVIEW_REQUIRED", undefined],
    ]);
    // The link is forgotten, and the Drafts are in Bank Data OE as the server keeps them.
    expect(folder.getSnapshot()).toEqual({ link: "", phase: "idle" });
    expect(runtime.historicalPrices.queries.getSnapshot().documents.map((d) => d.id)).toEqual([
      "hist-1",
      "hist-2",
    ]);
  });

  it("checks the folder again when an OE entered Bank Data OE after the check", async () => {
    let refuse = true;
    const server = backend({
      refuseTake: () => (refuse ? ((refuse = false), error(409, "ALREADY_IN_BANK")) : undefined),
    });
    const { folder, runtime } = connect(server);
    folder.edit(LINK);
    await folder.check();
    await folder.take();
    expect(folder.getSnapshot()).toMatchObject({ phase: "ready", check: { checkId: "check-2" } });
    expect(server.calls().filter((c) => c === "POST /api/bank/drive/checks")).toHaveLength(2);
    expect(runtime.historicalPrices.queries.getSnapshot().documents).toEqual([]);
  });

  it("keeps nothing and says so when the server refuses the pengambilan", async () => {
    const server = backend({ refuseTake: () => error(409, "DRIVE_FILE_MISMATCH") });
    const { folder, runtime } = connect(server);
    folder.edit(LINK);
    await folder.check();
    await folder.take();
    expect(folder.getSnapshot()).toMatchObject({
      phase: "ready",
      takeFailed: "Berkas belum tersimpan.",
    });
    expect(runtime.historicalPrices.queries.getSnapshot().documents).toEqual([]);
  });

  it("takes nothing when the server cannot read an OE now, and reads it again on Coba lagi", async () => {
    let refuse = true;
    const server = backend({
      refuseReading: () =>
        refuse ? ((refuse = false), error(503, "SPREADSHEET_NOT_READ")) : undefined,
    });
    const { folder, runtime } = connect(server);
    folder.edit(LINK);
    await folder.check();
    await folder.take();
    expect(folder.getSnapshot()).toMatchObject({
      phase: "ready",
      takeFailed: "Berkas belum bisa dibaca.",
    });
    expect(server.takes).toEqual([]);
    expect(runtime.historicalPrices.queries.getSnapshot().documents).toEqual([]);
    const records = await folder.take();
    expect(records).toHaveLength(2);
    expect(server.takes).toHaveLength(1);
  });

  it("tells a table the server cannot keep in the words of an upload", async () => {
    const server = backend({ refuseTake: () => error(503, "DOCUMENT_STORAGE_FAILED") });
    const { folder } = connect(server);
    folder.edit(LINK);
    await folder.check();
    await folder.take();
    expect(folder.getSnapshot()).toMatchObject({
      takeFailed: "Berkas belum dapat disimpan. Coba lagi.",
    });
  });
});
