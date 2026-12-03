// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule } from "./procurement";
import { documentsServerModule } from "./documents";
import { createDocumentsUseCases } from "../../modules/documents/application/use-cases";
import type { SpreadsheetSheet } from "../../modules/documents/domain/spreadsheet";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import { OFFER_PREPARATION } from "../local/documents/offer-spreadsheet";

vi.stubGlobal("crypto", webcrypto);

const OE_FILE = "public/files/OE-Perbaikan-Dermaga.xlsx";
const OFFER_FILE = "public/files/Penawaran-Karang-Bahari-Wiratama.xlsx";
const draft = {
  name: "Perbaikan Dermaga",
  number: "PRC-1",
  functionName: "Asset Operation Kalimantan",
  category: "Jasa",
} as const;

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: "rejected", issues: [] } }, { status });

interface WireSpreadsheet {
  id: string;
  procurement_id: string;
  vendor_id: string | null;
  role: "OE" | "VENDOR_BID";
  original_filename: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  uploaded_at: string;
  uploaded_by: { account_id: string; name: string };
  superseded_by: string | null;
  removed_at: string | null;
  extraction: null;
  review: null;
  spreadsheet: {
    revision: number;
    status: "REVIEW_REQUIRED" | "CONFIRMED";
    acknowledged: boolean;
    sheet: { id: string; name: string; row_count: number };
    warnings: string[];
  };
}
type Edit = {
  row_id: string;
  field: "material" | "services" | "combined" | "description";
  value: string | null;
};

/** The PRISM API for Pengadaan, Vendor, OE and Rincian Penawaran, kept in memory. */
function fakeBackend() {
  const procurements: {
    id: string;
    name: string;
    number: string;
    function_name: string;
    category: string;
    revision: number;
    created_at: string;
    vendors: { id: string; procurement_id: string; name: string; created_at: string }[];
  }[] = [];
  const documents: WireSpreadsheet[] = [];
  const tables = new Map<string, { candidate: SpreadsheetSheet; edits: Edit[] }>();
  const sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const state = {
    refuseConfirmation: undefined as Response | undefined,
    failList: false,
    /** Pengadaan whose OE Workspace has a Draft. */
    workspaceDrafts: new Set<string>(),
    /** The reader's answer; by default the tables the browser's reader finds in the file. */
    reading: undefined as Response | undefined,
    /** Answers of the reader's event stream, one per request, in order. */
    streams: [] as ((signal: AbortSignal | undefined) => Response)[],
  };
  let sequence = 0;
  const at = () => `2020-01-01T00:00:${String(++sequence).padStart(2, "0")}+00:00`;
  const reviewed = (id: string) => {
    const { candidate, edits } = tables.get(id)!;
    const sheet = structuredClone(candidate);
    for (const edit of edits) {
      const row = sheet.rows.find((r) => r.id === edit.row_id)!;
      if (edit.field === "description") row.description = edit.value!;
      else
        row[edit.field] = {
          ...row[edit.field]!,
          state: edit.value === null ? "BLANK" : "VALUE",
          value: edit.value,
        };
    }
    return sheet;
  };
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const [path, search = ""] = url.split("?");
    const query = new URLSearchParams(search);
    const method = init.method ?? "GET";
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (method !== "GET") sent.push({ method, path: url, body });
    if (path === "/api/procurements" && method === "POST") {
      const created = {
        id: `proc-${++sequence}`,
        ...(body as { name: string; function_name: string; category: string }),
        number: `PRC-2026-${String(sequence).padStart(3, "0")}`,
        revision: 1,
        created_at: at(),
        vendors: [],
      };
      procurements.unshift(created);
      return Response.json(created, { status: 201 });
    }
    const vendorPath = /^\/api\/procurements\/([^/]+)\/vendors$/.exec(path);
    if (vendorPath && method === "POST") {
      const procurement = procurements.find((p) => p.id === vendorPath[1])!;
      const vendor = {
        id: `vendor-${++sequence}`,
        procurement_id: procurement.id,
        name: body.name as string,
        created_at: at(),
      };
      procurement.vendors.push(vendor);
      return Response.json({ ...vendor, procurement_revision: 2 }, { status: 201 });
    }
    if (path === "/api/spreadsheet-readings" && method === "POST") {
      if (state.reading) return state.reading.clone();
      // A Folder Pengadaan file is one the server keeps; these tests keep the synthetic files.
      const bytes = body.drive_file
        ? readFileSync(body.role === "OE" ? OE_FILE : OFFER_FILE)
        : Buffer.from(body.content as string, "base64");
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const sheets = await (body.role === "OE" ? OE_PREPARATION : OFFER_PREPARATION).parse(buffer);
      return Response.json({ document_kind: body.role, sheet_id: sheets[0].id, sheets });
    }
    if (path === "/api/spreadsheet-readings/stream" && method === "POST") {
      const answer = state.streams.shift();
      if (!answer) throw new Error("No stream answer prepared");
      return answer(init.signal ?? undefined);
    }
    const uploadPath = /^\/api\/procurements\/([^/]+)\/spreadsheets$/.exec(path);
    if (uploadPath && method === "POST") {
      const role = body.role as "OE" | "VENDOR_BID";
      const current = documents.find(
        (d) =>
          d.procurement_id === uploadPath[1] &&
          d.role === role &&
          !d.superseded_by &&
          !d.removed_at &&
          (role === "OE" || d.vendor_id === body.vendor_id),
      );
      const replaces = body.replaces as
        { document_id: string; expected_revision: number } | undefined;
      if (role === "OE" && state.workspaceDrafts.has(uploadPath[1]))
        return refuse(409, "OE_WORKSPACE_DRAFT");
      if (role === "OE" && current && !replaces) return refuse(409, "OWNER_ESTIMATE_EXISTS");
      if (
        replaces &&
        (current?.id !== replaces.document_id ||
          current.spreadsheet.revision !== replaces.expected_revision)
      )
        return refuse(409, "STALE_REVISION");
      const sheet = body.sheet as SpreadsheetSheet;
      // A Folder Pengadaan file is named, not sent: its bytes are already on the server.
      const bytes = body.drive_file
        ? Buffer.alloc(1000)
        : Buffer.from(body.content as string, "base64");
      const document: WireSpreadsheet = {
        id: `doc-${++sequence}`,
        procurement_id: uploadPath[1],
        vendor_id: (body.vendor_id as string | undefined) ?? null,
        role,
        original_filename: body.filename as string,
        content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        byte_size: bytes.byteLength,
        sha256: "b".repeat(64),
        uploaded_at: at(),
        uploaded_by: { account_id: "acc-1", name: "Dewi Evaluator" },
        superseded_by: null,
        removed_at: null,
        extraction: null,
        review: null,
        spreadsheet: {
          revision: 1,
          status: "REVIEW_REQUIRED",
          acknowledged: false,
          sheet: { id: sheet.id, name: sheet.name, row_count: sheet.rows.length },
          warnings: sheet.warnings,
        },
      };
      if (current) current.superseded_by = document.id;
      tables.set(document.id, { candidate: sheet, edits: [] });
      documents.push(document);
      return Response.json(document, { status: 201 });
    }
    const documentPath =
      /^\/api\/procurements\/([^/]+)\/documents\/([^/]+)(\/spreadsheet(?:\/confirmation)?|\/discard)?$/.exec(
        path,
      );
    if (documentPath) {
      const document = documents.find(
        (d) => d.id === documentPath[2] && d.procurement_id === documentPath[1],
      );
      if (!document) return refuse(404, "RESOURCE_NOT_FOUND");
      const review = document.spreadsheet;
      const route = documentPath[3] ?? "";
      if (route === "/spreadsheet" && method === "GET")
        return Response.json({
          ...review,
          candidate: tables.get(document.id)!.candidate,
          reviewed: review.status === "CONFIRMED" ? reviewed(document.id) : null,
          edits: tables.get(document.id)!.edits,
        });
      if (document.removed_at) return refuse(409, "DOCUMENT_REMOVED");
      if (document.superseded_by) return refuse(409, "DOCUMENT_REPLACED");
      const expected = Number(body.expected_revision ?? query.get("expected_revision"));
      if (expected !== review.revision) return refuse(409, "STALE_REVISION");
      if (route === "/spreadsheet/confirmation" && method === "POST") {
        if (state.refuseConfirmation) return state.refuseConfirmation;
        const edits = body.edits as Edit[];
        if (edits.length || review.status !== "CONFIRMED") {
          tables.get(document.id)!.edits.push(...edits);
          review.revision += 1;
          review.status = "CONFIRMED";
          review.acknowledged = body.acknowledged as boolean;
        }
        return Response.json(document);
      }
      if (route === "/discard" && method === "POST") {
        if (review.status === "CONFIRMED") return refuse(409, "DOCUMENT_CONFIRMED");
        documents.splice(documents.indexOf(document), 1);
        for (const replaced of documents)
          if (replaced.superseded_by === document.id) replaced.superseded_by = null;
        return new Response(null, { status: 204 });
      }
      if (route === "" && method === "DELETE") {
        document.removed_at = at();
        return Response.json(document);
      }
    }
    if (path === "/api/procurements") return Response.json({ items: procurements });
    if (path === "/api/activities") return Response.json({ items: [] });
    if (path === "/api/documents")
      return state.failList ? refuse(503, "UNAVAILABLE") : Response.json({ items: documents });
    return refuse(404, "RESOURCE_NOT_FOUND");
  });
  const tableReads = () =>
    request.mock.calls.filter(([url, init]) => url.endsWith("/spreadsheet") && !init.method).length;
  return { documents, tables, sent, state, request, tableReads };
}

function connect(backend: ReturnType<typeof fakeBackend>) {
  const server = createServerRuntime({
    client: createHttpClient({ request: backend.request }),
    modules: [procurementServerModule, documentsServerModule()],
  });
  const documents = createDocumentsUseCases({
    gateway: server.runtime.documents.gateway,
    processing: server.runtime.processing,
    prices: server.runtime.priceDeviation.gateway,
    ownerEstimate: server.runtime.ownerEstimate,
    offerSpreadsheet: server.runtime.offerSpreadsheet,
  });
  return { ...server, documents };
}

const file = (path: string) => {
  const bytes = new Uint8Array(readFileSync(path));
  return {
    name: path.split("/").pop()!,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer,
  };
};

async function procurementWithVendor(app: ReturnType<typeof connect>) {
  await app.reload();
  const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
  const vendor = await app.runtime.procurement.gateway.addVendor(
    procurement.id,
    "PT Karang Bahari Wiratama",
  );
  return { procurement, vendor };
}

const documentsOf = (app: ReturnType<typeof connect>) =>
  app.runtime.documents.queries.getSnapshot().documents;

async function publishOE(app: ReturnType<typeof connect>, procurementId: string) {
  const prepared = await app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined);
  return {
    prepared,
    document: await app.documents.publishOwnerEstimate({
      pendingId: prepared.id,
      sheetId: prepared.sheets[0].id,
      procurementId,
    }),
  };
}

/** A cell the Evaluator may change: a work line's Material. */
const itemRow = (sheet: SpreadsheetSheet) =>
  sheet.rows.find((row) => row.kind === "ITEM" && row.scope === "SPLIT")!;

describe("OE kept on the server", () => {
  it("sends the original file with the table the server read, and opens it again after a reload and for another Akun", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);

    const { prepared, document } = await publishOE(app, procurement.id);

    const [upload] = backend.sent.filter((s) => s.path.endsWith("/spreadsheets"));
    expect(upload.path).toBe(`/api/procurements/${procurement.id}/spreadsheets`);
    expect(upload.body).toMatchObject({ role: "OE", filename: "OE-Perbaikan-Dermaga.xlsx" });
    expect(upload.body).not.toHaveProperty("vendor_id");
    expect(Buffer.from(upload.body.content as string, "base64")).toEqual(readFileSync(OE_FILE));
    // The table goes as read; the row ids the page uses are the server document's.
    expect(upload.body.sheet).toEqual(prepared.sheets[0].table);
    expect(document).toMatchObject({
      id: backend.documents[0].id,
      kind: "OE",
      status: "REVIEW_REQUIRED",
      revision: 1,
      sourceId: backend.documents[0].id,
    });
    const candidate = document.ownerEstimate!.candidate;
    expect(candidate.rows[0].id).toBe(
      `${document.id}/${prepared.sheets[0].table.sourceSheet ?? prepared.sheets[0].table.name}:r${candidate.rows[0].sourceRow}`,
    );
    expect(app.documents.availableSources().find((s) => s.id === document.sourceId)).toEqual({
      id: document.id,
      name: "OE-Perbaikan-Dermaga.xlsx",
      path: `/api/procurements/${procurement.id}/documents/${document.id}/content`,
      kind: "OE",
    });

    // Another Akun, or the same tab loaded again, reads it from the server.
    const other = connect(backend);
    await other.reload();
    const loaded = documentsOf(other).find((d) => d.id === document.id)!;
    expect(loaded.ownerEstimate).toEqual(document.ownerEstimate);
    expect(loaded).toMatchObject({ status: "REVIEW_REQUIRED", revision: 1, kind: "OE" });
    const reads = backend.tableReads();
    await other.reload();
    // A table of one revision is not fetched again.
    expect(backend.tableReads()).toBe(reads);
  });

  it("names a Folder Pengadaan file the server keeps instead of sending it again", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const prepared = await app.documents.prepareOwnerEstimate(
      { ...file(OE_FILE), stored: { driveFileId: "drive-file-1" } },
      () => undefined,
    );
    await app.documents.publishOwnerEstimate({
      pendingId: prepared.id,
      sheetId: prepared.sheets[0].id,
      procurementId: procurement.id,
    });
    const [upload] = backend.sent.filter((s) => s.path.endsWith("/spreadsheets"));
    expect(upload.body).not.toHaveProperty("content");
    expect(upload.body.drive_file).toEqual({
      id: "drive-file-1",
      sha256: createHash("sha256").update(readFileSync(OE_FILE)).digest("hex"),
    });
    expect(upload.body.sheet).toEqual(prepared.sheets[0].table);
  });

  it("saves and confirms on the server with the row ids as read, and reloads the confirmed table", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    const row = itemRow(document.ownerEstimate!.candidate);

    const saved = await app.documents.saveAndConfirmOwnerEstimate({
      documentId: document.id,
      expectedRevision: 1,
      edits: [{ rowId: row.id, field: "material", value: "1234.5" }],
      acknowledged: true,
    });

    const confirmation = backend.sent.find((s) => s.path.endsWith("/confirmation"))!;
    expect(confirmation.body).toEqual({
      expected_revision: 1,
      edits: [
        { row_id: row.id.slice(`${document.id}/`.length), field: "material", value: "1234.5" },
      ],
      acknowledged: true,
    });
    expect(saved).toMatchObject({ status: "CONFIRMED", revision: 2, acknowledged: true });
    const reviewedRow = saved.ownerEstimate!.reviewed!.rows.find((r) => r.id === row.id)!;
    expect(reviewedRow.material).toMatchObject({ state: "VALUE", value: "1234.5" });
    expect(saved.ownerEstimate!.candidate).toEqual(document.ownerEstimate!.candidate);

    const other = connect(backend);
    await other.reload();
    expect(documentsOf(other).find((d) => d.id === document.id)).toMatchObject({
      status: "CONFIRMED",
      revision: 2,
    });
  });

  it("keeps the server's answer when the reload after confirming fails", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    const row = itemRow(document.ownerEstimate!.candidate);
    backend.state.failList = true;

    const saved = await app.documents.saveAndConfirmOwnerEstimate({
      documentId: document.id,
      expectedRevision: 1,
      edits: [{ rowId: row.id, field: "material", value: "7" }],
      acknowledged: true,
    });

    expect(saved).toMatchObject({ status: "CONFIRMED", revision: 2 });
    expect(saved.ownerEstimate!.reviewed!.rows.find((r) => r.id === row.id)!.material.value).toBe(
      "7",
    );
  });

  it("discards an OE never confirmed on the server, and refuses a confirmed one", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    const current = documentsOf(app).find((d) => d.id === document.id)!;

    await app.documents.discardUpload(current);

    expect(backend.sent.at(-1)).toMatchObject({
      method: "POST",
      path: `/api/procurements/${procurement.id}/documents/${document.id}/discard?expected_revision=1`,
    });
    expect(documentsOf(app).find((d) => d.id === document.id)).toBeUndefined();

    const { document: again } = await publishOE(app, procurement.id);
    await app.documents.saveAndConfirmOwnerEstimate({
      documentId: again.id,
      expectedRevision: 1,
      edits: [],
      acknowledged: true,
    });
    await expect(
      app.documents.discardUpload(documentsOf(app).find((d) => d.id === again.id)!),
    ).rejects.toMatchObject({
      code: "DOCUMENT_CONFIRMED",
      message: "Dokumen ini sudah dikonfirmasi dan tidak dapat dibuang.",
    });
  });

  it("checks Ganti OE as the page does, and the server marks the old OE replaced", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    const uploads = () => backend.sent.filter((s) => s.path.endsWith("/spreadsheets")).length;

    await expect(publishOE(app, procurement.id)).rejects.toMatchObject({
      code: "OWNER_ESTIMATE_EXISTS",
      message: "Pengadaan ini sudah memiliki OE. Gunakan Ganti OE untuk memperbaruinya.",
    });
    expect(uploads()).toBe(1);

    const prepared = await app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined);
    const replacement = await app.documents.publishOwnerEstimate({
      pendingId: prepared.id,
      sheetId: prepared.sheets[0].id,
      procurementId: procurement.id,
      replacement: { id: document.id, revision: 1 },
    });
    expect(backend.sent.at(-1)!.body.replaces).toEqual({
      document_id: document.id,
      expected_revision: 1,
    });
    expect(documentsOf(app).find((d) => d.id === document.id)!.supersededBy).toBe(replacement.id);
  });

  it("shows a refusal in the page's words and reloads when the OE changed elsewhere", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    // Another Akun confirms first.
    const other = connect(backend);
    await other.reload();
    await other.documents.saveAndConfirmOwnerEstimate({
      documentId: document.id,
      expectedRevision: 1,
      edits: [],
      acknowledged: true,
    });

    await expect(
      app.documents.saveAndConfirmOwnerEstimate({
        documentId: document.id,
        expectedRevision: 1,
        edits: [],
        acknowledged: true,
      }),
    ).rejects.toMatchObject({
      code: "STALE_REVISION",
      message: "Data telah berubah. Buka kembali versi terbaru.",
    });
    expect(documentsOf(app).find((d) => d.id === document.id)!.revision).toBe(2);
  });

  it("is refused while another Akun builds the OE in OE Workspace", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    backend.state.workspaceDrafts.add(procurement.id);
    await expect(publishOE(app, procurement.id)).rejects.toMatchObject({
      code: "OE_WORKSPACE_DRAFT",
      message: "OE sedang disusun di OE Workspace.",
    });
  });

  it("keeps the page's own checks before any request", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);
    const before = backend.sent.length;

    await expect(
      app.documents.saveAndConfirmOwnerEstimate({
        documentId: document.id,
        expectedRevision: 1,
        edits: [{ rowId: "unknown", field: "material", value: "1" }],
        acknowledged: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_CELL" });
    expect(backend.sent.length).toBe(before);
  });

  it("removes the OE on the server, after which a new OE can be uploaded", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const { document } = await publishOE(app, procurement.id);

    await app.documents.removeOwnerEstimate(procurement.id, document.id, 1);

    expect(backend.sent.at(-1)).toMatchObject({
      method: "DELETE",
      path: `/api/procurements/${procurement.id}/documents/${document.id}?expected_revision=1`,
    });
    expect(documentsOf(app).find((d) => d.id === document.id)!.removedAt).toBeDefined();
    await expect(publishOE(app, procurement.id)).resolves.toBeDefined();
  });
});

describe("Rincian Penawaran kept on the server", () => {
  it("is published to its Vendor, confirmed, and removed on the server without calculating HEA", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const prepared = await app.documents.prepareOfferSpreadsheet(file(OFFER_FILE), () => undefined);

    const document = await app.documents.publishOfferSpreadsheet({
      pendingId: prepared.id,
      sheetId: prepared.sheets[0].id,
      procurementId: procurement.id,
      vendorId: vendor.id,
    });

    expect(backend.sent.at(-1)!.body).toMatchObject({ role: "VENDOR_BID", vendor_id: vendor.id });
    expect(document).toMatchObject({
      kind: "OFFER",
      vendorId: vendor.id,
      status: "REVIEW_REQUIRED",
      offerSpreadsheet: { status: "REVIEW_REQUIRED", acknowledged: false },
    });

    await app.documents.saveAndConfirmOfferSpreadsheet({
      documentId: document.id,
      expectedRevision: 1,
      edits: [],
      acknowledged: true,
    });
    const confirmed = documentsOf(app).find((d) => d.id === document.id)!;
    expect(confirmed).toMatchObject({
      status: "CONFIRMED",
      revision: 2,
      offerSpreadsheet: { status: "CONFIRMED", acknowledged: true },
    });
    expect(confirmed.offerSpreadsheet!.reviewed).toEqual(confirmed.offerSpreadsheet!.candidate);

    await app.documents.removeVendorDocument(procurement.id, document.id, 2);
    expect(backend.sent.at(-1)!.method).toBe("DELETE");
    expect(documentsOf(app).find((d) => d.id === document.id)!.removedAt).toBeDefined();
    expect(backend.request.mock.calls.some(([url]) => url.includes("/hea"))).toBe(false);
  });

  it("needs a Vendor of the Pengadaan, as the page checks", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    const prepared = await app.documents.prepareOfferSpreadsheet(file(OFFER_FILE), () => undefined);
    await expect(
      app.documents.publishOfferSpreadsheet({
        pendingId: prepared.id,
        sheetId: prepared.sheets[0].id,
        procurementId: procurement.id,
        vendorId: "vendor-elsewhere",
      }),
    ).rejects.toMatchObject({ code: "VENDOR_REQUIRED" });
    expect(backend.sent.some((s) => s.path.endsWith("/spreadsheets"))).toBe(false);
  });
});

const amount = (
  state: "VALUE" | "BLANK" | "UNAVAILABLE",
  value: string | null,
  cell: string,
  extra: Record<string, unknown> = {},
) => ({ state, value, cell, ...extra });

/** A detail table as the server's reader answers it, with a label and a derived Harga Satuan. */
const checkedSheet = (name: string): SpreadsheetSheet => ({
  id: name,
  name,
  warnings: ["Total akhir tidak sama dengan jumlah Kelompok Pekerjaan."],
  rows: [
    {
      id: `${name}:r4`,
      sourceRow: 4,
      level: 0,
      number: "I",
      description: "PERSIAPAN",
      descriptionCells: ["B4"],
      kind: "CATEGORY",
      scope: "SPLIT",
      material: amount("BLANK", null, "G4"),
      services: amount("BLANK", null, "H4"),
    },
    {
      id: `${name}:r5`,
      sourceRow: 5,
      parentId: `${name}:r4`,
      level: 1,
      number: "1",
      description: "Biaya K3",
      descriptionCells: ["B5"],
      kind: "ITEM",
      scope: "SPLIT",
      material: amount("VALUE", "500000", "G5"),
      services: amount("BLANK", null, "H5"),
      checks: [{ code: "VOLUME_MISSING", reason: "Volume tidak terbaca" }],
    },
    {
      id: `${name}:r6`,
      sourceRow: 6,
      parentId: `${name}:r4`,
      level: 1,
      number: "2",
      description: "Urugan",
      descriptionCells: ["B6"],
      kind: "ITEM",
      scope: "SPLIT",
      material: amount("VALUE", "1000000", "G6"),
      services: amount("BLANK", null, "H6"),
      unit: { state: "VALUE", value: "m3", cell: "D6" },
      volume: amount("VALUE", "4", "C6"),
      unitPrice: {
        material: amount("VALUE", "250000", "G6", { derived: true }),
        services: amount("BLANK", null, "F6"),
      },
    },
  ],
});

const readings = (backend: ReturnType<typeof fakeBackend>) =>
  backend.sent.filter((s) => s.path === "/api/spreadsheet-readings");

describe("OE and Rincian Penawaran read on the server", () => {
  it("sends the file to the reader, offers only its detail tables with its choice first, and keeps the labels", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    backend.state.reading = Response.json({
      document_kind: "OE",
      sheet_id: "RAB",
      sheets: [checkedSheet("Lampiran"), checkedSheet("RAB")],
    });
    const labels: string[] = [];

    const prepared = await app.documents.prepareOwnerEstimate(file(OE_FILE), (label) =>
      labels.push(label),
    );

    expect(labels).toEqual(["Membaca berkas"]);
    const [reading] = readings(backend);
    expect(reading.body).toEqual({
      filename: "OE-Perbaikan-Dermaga.xlsx",
      content: readFileSync(OE_FILE).toString("base64"),
      role: "OE",
    });
    expect(prepared.sheets.map((s) => [s.id, s.rows])).toEqual([
      ["Lampiran", 3],
      ["RAB", 3],
    ]);
    expect(prepared.sheetId).toBe("RAB");

    const document = await app.documents.publishOwnerEstimate({
      pendingId: prepared.id,
      sheetId: "RAB",
      procurementId: procurement.id,
    });
    const [upload] = backend.sent.filter((s) => s.path.endsWith("/spreadsheets"));
    expect(upload.body.sheet).toEqual(checkedSheet("RAB"));

    const other = connect(backend);
    await other.reload();
    const rows = documentsOf(other).find((d) => d.id === document.id)!.ownerEstimate!.candidate
      .rows;
    expect(rows[1].checks).toEqual([{ code: "VOLUME_MISSING", reason: "Volume tidak terbaca" }]);
    expect(rows[2].unitPrice!.material).toMatchObject({ value: "250000", derived: true });
  });

  it.each(["OE Lama.xls", "OE Bermakro.xlsm"])(
    "sends %s to the reader and keeps the file as it is",
    async (name) => {
      const backend = fakeBackend();
      const app = connect(backend);
      const { procurement } = await procurementWithVendor(app);
      backend.state.reading = Response.json({
        document_kind: "OE",
        sheet_id: "RAB",
        sheets: [checkedSheet("RAB")],
      });

      const prepared = await app.documents.prepareOwnerEstimate(
        { ...file(OE_FILE), name },
        () => undefined,
      );
      await app.documents.publishOwnerEstimate({
        pendingId: prepared.id,
        sheetId: "RAB",
        procurementId: procurement.id,
      });

      expect(readings(backend)[0].body).toMatchObject({ filename: name, role: "OE" });
      const [upload] = backend.sent.filter((s) => s.path.endsWith("/spreadsheets"));
      expect(upload.body).toMatchObject({ filename: name });
      expect(Buffer.from(upload.body.content as string, "base64")).toEqual(readFileSync(OE_FILE));
    },
  );

  it("refuses a file of another format before sending it", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);

    await expect(
      app.documents.prepareOfferSpreadsheet(
        { ...file(OFFER_FILE), name: "Penawaran.csv" },
        () => undefined,
      ),
    ).rejects.toThrow("Pilih XLSX, XLSM, atau XLS penawaran dengan ukuran maksimal 50 MiB.");
    expect(readings(backend)).toEqual([]);
  });

  it("sends a workbook of up to 50 MiB to the reader and refuses a larger one first", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    const offer = readFileSync(OFFER_FILE);
    const sheets = await OFFER_PREPARATION.parse(
      offer.buffer.slice(offer.byteOffset, offer.byteOffset + offer.byteLength),
    );
    backend.state.reading = Response.json({
      document_kind: "VENDOR_BID",
      sheet_id: sheets[0].id,
      sheets,
    });
    const sized = (size: number) => ({
      name: "Penawaran Besar.xlsx",
      size,
      arrayBuffer: async () => new ArrayBuffer(size),
    });

    await expect(
      app.documents.prepareOfferSpreadsheet(sized(50 * 1024 * 1024 + 1), () => undefined),
    ).rejects.toThrow("Pilih XLSX, XLSM, atau XLS penawaran dengan ukuran maksimal 50 MiB.");
    expect(readings(backend)).toEqual([]);
    await expect(
      app.documents.prepareOfferSpreadsheet(sized(50 * 1024 * 1024), () => undefined),
    ).resolves.toMatchObject({ sheetId: sheets[0].id });
    expect(readings(backend)).toHaveLength(1);
    // Turning 50 MiB into base64 is slow under load.
  }, 30_000);

  it("reads a Rincian Penawaran as one", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);

    await app.documents.prepareOfferSpreadsheet(file(OFFER_FILE), () => undefined);

    expect(readings(backend)[0].body).toMatchObject({
      filename: "Penawaran-Karang-Bahari-Wiratama.xlsx",
      role: "VENDOR_BID",
    });
  });

  it("reads a Folder Pengadaan file the server keeps without sending it again", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);

    await app.documents.prepareOfferSpreadsheet(
      { ...file(OFFER_FILE), stored: { driveFileId: "drive-file-1" } },
      () => undefined,
    );

    expect(readings(backend)[0].body).toEqual({
      filename: "Penawaran-Karang-Bahari-Wiratama.xlsx",
      drive_file: {
        id: "drive-file-1",
        sha256: createHash("sha256").update(readFileSync(OFFER_FILE)).digest("hex"),
      },
      role: "VENDOR_BID",
    });
  });

  it("reads the same file again after a reading that failed", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.reading = refuse(503, "SPREADSHEET_NOT_READ");
    const chosen = file(OE_FILE);

    await expect(app.documents.prepareOwnerEstimate(chosen, () => undefined)).rejects.toMatchObject(
      { code: "SPREADSHEET_NOT_READ", message: "Berkas belum bisa dibaca." },
    );

    backend.state.reading = undefined;
    await expect(
      app.documents.prepareOwnerEstimate(chosen, () => undefined),
    ).resolves.toMatchObject({ name: "OE-Perbaikan-Dermaga.xlsx" });
    expect(readings(backend)).toHaveLength(2);
  });

  it.each([
    [415, "UNSUPPORTED_DOCUMENT", "Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 50 MiB."],
    [422, "DOCUMENT_UNREADABLE", "Berkas tidak dapat dibaca. Periksa berkas dan unggah kembali."],
  ])("words a refused reading (%s %s) for the page", async (status, code, message) => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.reading = refuse(status, code);

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined),
    ).rejects.toMatchObject({ code, message });
  });

  it("reads a workbook PRISM wrote in its own OE layout in the browser, without the reader", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);

    const prepared = await app.documents.prepareOwnerEstimate(
      { ...file(OE_FILE), ownLayout: true },
      () => undefined,
    );

    expect(readings(backend)).toEqual([]);
    expect(prepared.sheets[0].table).toEqual(
      (await OE_PREPARATION.parse(await file(OE_FILE).arrayBuffer()))[0],
    );
  });
});

/** A message of the reader's event stream. */
const message = (event: string, data: unknown) =>
  `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
const progress = (step: string, done: number, parts: number, seconds: number) =>
  message("progress", { step, done, parts, seconds });

/**
 * An event stream that sends `chunks` as they are, then closes, or breaks as a lost connection
 * does (`ending: "break"`), or waits until the request is cancelled (`ending: "hold"`).
 */
function eventStream(chunks: string[], ending: "close" | "break" | "hold" = "close") {
  return (signal: AbortSignal | undefined) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        if (ending === "close") controller.close();
        if (ending === "break") controller.error(new TypeError("network error"));
        signal?.addEventListener("abort", () =>
          controller.error(new DOMException("The operation was aborted.", "AbortError")),
        );
      },
    });
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  };
}

const streamed = (backend: ReturnType<typeof fakeBackend>) =>
  backend.request.mock.calls.filter(([url]) => url === "/api/spreadsheet-readings/stream");

describe("OE and Rincian Penawaran read with news of the reader's steps", () => {
  it("follows the reader's steps over its event stream and ends with its tables", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    const result = { document_kind: "OE", sheet_id: "RAB", sheets: [checkedSheet("RAB")] };
    const answer = message("result", result);
    backend.state.streams.push(
      eventStream([
        ": ping\r\n\r\n",
        progress("OPEN", 0, 2, 13),
        // A message may arrive in pieces.
        progress("READ", 1, 2, 13).slice(0, 20),
        progress("READ", 1, 2, 13).slice(20),
        ": ping\r\n\r\n",
        progress("READ", 2, 2, 13) + progress("CHECK", 2, 2, 13),
        answer.slice(0, answer.length - 7),
        answer.slice(answer.length - 7),
      ]),
    );
    const steps: unknown[] = [];

    const prepared = await app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {
      onProgress: (step) => steps.push(step),
    });

    expect(steps).toEqual([
      { step: "OPEN", done: 0, parts: 2, seconds: 13 },
      { step: "READ", done: 1, parts: 2, seconds: 13 },
      { step: "READ", done: 2, parts: 2, seconds: 13 },
      { step: "CHECK", done: 2, parts: 2, seconds: 13 },
    ]);
    expect(prepared).toMatchObject({ name: OE_FILE.split("/").pop(), sheetId: "RAB" });
    expect(prepared.sheets.map((sheet) => sheet.table)).toEqual([checkedSheet("RAB")]);
    const [[, init]] = streamed(backend);
    expect(init.headers).toMatchObject({ Accept: "text/event-stream" });
    expect(JSON.parse(String(init.body))).toEqual({
      filename: "OE-Perbaikan-Dermaga.xlsx",
      content: readFileSync(OE_FILE).toString("base64"),
      role: "OE",
    });
    // The plain reading is not asked as well.
    expect(readings(backend)).toEqual([]);
  });

  it("keeps the plain reading where nobody follows the steps", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);

    await app.documents.prepareOfferSpreadsheet(file(OFFER_FILE), () => undefined);

    expect(readings(backend)).toHaveLength(1);
    expect(streamed(backend)).toEqual([]);
    expect(app.documents.readsSpreadsheetsWithSteps).toBe(true);
  });

  it("takes a Rincian Penawaran workbook of up to 50 MiB", () => {
    expect(connect(fakeBackend()).documents.offerSpreadsheetMaxBytes).toBe(50 * 1024 * 1024);
  });

  it.each([
    ["SPREADSHEET_NOT_READ", 503, "Berkas belum bisa dibaca."],
    ["DOCUMENT_UNREADABLE", 422, "Berkas tidak dapat dibaca. Periksa berkas dan unggah kembali."],
  ])("words the reader's error message %s as a refused reading", async (code, status, words) => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(
      eventStream([progress("OPEN", 0, 1, 6), message("error", { status, code })]),
    );

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).rejects.toMatchObject({ code, message: words });
    // A refusal is the reader's answer, not a lost connection: it is not asked again.
    expect(streamed(backend)).toHaveLength(1);
  });

  it.each([
    [
      "the session ended",
      () => refuse(401, "SESSION_EXPIRED"),
      "Sesi berakhir. Masuk lagi, lalu ulangi.",
    ],
    ["the server failed", () => refuse(500, "INTERNAL_ERROR"), "Berkas belum bisa dibaca."],
    [
      "a proxy answered for a stopped server",
      () => new Response("<html>Bad gateway</html>", { status: 502 }),
      "Jawaban server tidak dapat dibaca. Coba lagi.",
    ],
    [
      "the reader is switched off",
      eventStream([message("error", { status: 503, code: "SPREADSHEET_READING_DISABLED" })]),
      "Pembacaan berkas sedang tidak tersedia.",
    ],
  ])("may read the same file again when %s", async (_, answer, words) => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(answer);

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).rejects.toMatchObject({ code: "SPREADSHEET_NOT_READ", message: words });
    expect(streamed(backend)).toHaveLength(1);
  });

  it("finds no detail table in a file the reader judged no input", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(
      eventStream([message("result", { document_kind: "NOT_INPUT", sheet_id: null, sheets: [] })]),
    );

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).rejects.toMatchObject({
      code: "NOT_INPUT",
      message: "Tabel rincian tidak ditemukan di berkas ini.",
    });
  });

  it("sends the same file once more when the stream breaks, without asking", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(
      eventStream([progress("OPEN", 0, 1, 6)], "break"),
      eventStream([
        progress("OPEN", 0, 1, 6),
        message("result", { document_kind: "OE", sheet_id: "RAB", sheets: [checkedSheet("RAB")] }),
      ]),
    );

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).resolves.toMatchObject({ sheetId: "RAB" });
    const [first, second] = streamed(backend);
    expect(second[1].body).toBe(first[1].body);
  });

  it.each([
    ["breaks", "break" as const],
    ["closes before its answer", "close" as const],
  ])("fails as an unread file when the stream %s twice", async (_, ending) => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(
      eventStream([progress("OPEN", 0, 1, 6)], ending),
      eventStream([], ending),
    );

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).rejects.toMatchObject({ code: "SPREADSHEET_NOT_READ" });
    expect(streamed(backend)).toHaveLength(2);
  });

  it("sends once more when the server cannot be reached at first", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(
      () => {
        throw new TypeError("Failed to fetch");
      },
      eventStream([
        message("result", { document_kind: "OE", sheet_id: "RAB", sheets: [checkedSheet("RAB")] }),
      ]),
    );

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).resolves.toMatchObject({ sheetId: "RAB" });
    expect(streamed(backend)).toHaveLength(2);
  });

  it("is refused before the stream as before, and not sent again", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await procurementWithVendor(app);
    backend.state.streams.push(() => refuse(413, "DOCUMENT_TOO_LARGE"));

    await expect(
      app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {}),
    ).rejects.toMatchObject({
      code: "DOCUMENT_TOO_LARGE",
      message: "Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 50 MiB.",
    });
    expect(streamed(backend)).toHaveLength(1);
  });

  it("stops when its caller cancels, without sending again or keeping the file", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement } = await procurementWithVendor(app);
    backend.state.streams.push(eventStream([progress("OPEN", 0, 1, 6)], "hold"));
    const controller = new AbortController();
    const steps: unknown[] = [];

    const reading = app.documents.prepareOwnerEstimate(file(OE_FILE), () => undefined, {
      signal: controller.signal,
      onProgress: (step) => {
        steps.push(step);
        controller.abort();
      },
    });

    await expect(reading).rejects.toMatchObject({ name: "AbortError" });
    expect(steps).toHaveLength(1);
    expect(streamed(backend)).toHaveLength(1);
    // Nothing is held to publish.
    await expect(
      app.documents.publishOwnerEstimate({
        pendingId: "oe-source-1",
        sheetId: "RAB",
        procurementId: procurement.id,
      }),
    ).rejects.toThrow("Pembacaan OE tidak ditemukan. Unggah kembali.");
  });
});
