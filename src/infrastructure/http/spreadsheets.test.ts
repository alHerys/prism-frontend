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
  it("sends the original file with the table read in the browser, and opens it again after a reload and for another Akun", async () => {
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
