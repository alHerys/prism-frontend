// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule } from "./procurement";
import { documentsServerModule, readServerDocument } from "./documents";
import { createDocumentsUseCases } from "../../modules/documents/application/use-cases";
import type { IntakeItem } from "../../modules/documents/domain/intake";
import type { SessionEndReason } from "../../shared/kernel/session";

const HASH_A = "a".repeat(64);
const PDF = new TextEncoder().encode("%PDF-1.7 synthetic");

const draft = {
  name: "Pengecatan Tangki",
  number: "PRC-1",
  functionName: "Asset Operation Kalimantan",
  category: "Jasa",
} as const;

const figure = (value: string | null, quote: string | null = value, page: number | null = 1) => ({
  value,
  quote,
  page,
});
const CANDIDATE = {
  vendor_name: "PT Contoh",
  vendor_quote: "PT Contoh",
  hpb: figure("1000", "1.000"),
  hpj: figure("2000", "2.000"),
  knb: figure("50"),
  tkdn_barang: figure("0.4", "40%"),
  tkdn_jasa: figure("0.6", "60%"),
  komponen_biaya: null,
};

interface WireDocument {
  id: string;
  procurement_id: string;
  vendor_id: string;
  role: "FORM_A5";
  original_filename: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  uploaded_at: string;
  uploaded_by: { account_id: string; name: string };
  superseded_by: string | null;
  removed_at: string | null;
  extraction: {
    provider: string;
    status: "EXTRACTED" | "FAILED";
    candidate: unknown;
    warnings: string[];
    failure_code: string | null;
    created_at: string;
  };
}

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: "rejected", issues: [] } }, { status });

/** The PRISM API for Pengadaan, Vendor, documents and Form A5 reading, kept in memory. */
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
  const documents: WireDocument[] = [];
  const uploads: { url: string; headers: Record<string, string>; bytes: Uint8Array }[] = [];
  const state = {
    failExtraction: false,
    refuseUpload: undefined as Response | undefined,
    sessionEnded: false,
  };
  let sequence = 0;
  const at = () => `2020-01-01T00:00:${String(++sequence).padStart(2, "0")}+00:00`;
  const actor = { account_id: "acc-1", name: "Dewi Evaluator" };
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    if (state.sessionEnded)
      return Response.json({ error_code: "SESSION_EXPIRED" }, { status: 401 });
    const [path, search = ""] = url.split("?");
    const query = new URLSearchParams(search);
    if (path === "/api/procurements" && init.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        name: string;
        number: string;
        function_name: string;
        category: string;
      };
      const created = {
        id: `proc-${++sequence}`,
        ...body,
        revision: 1,
        created_at: at(),
        vendors: [],
      };
      procurements.unshift(created);
      return Response.json(created, { status: 201 });
    }
    const vendorPath = /^\/api\/procurements\/([^/]+)\/vendors$/.exec(path);
    if (vendorPath && init.method === "POST") {
      const procurement = procurements.find((p) => p.id === vendorPath[1])!;
      const body = JSON.parse(String(init.body)) as { name: string };
      if (procurement.vendors.some((v) => v.name === body.name))
        return refuse(409, "DUPLICATE_VENDOR");
      const vendor = {
        id: `vendor-${++sequence}`,
        procurement_id: procurement.id,
        name: body.name,
        created_at: at(),
      };
      procurement.vendors.push(vendor);
      return Response.json({ ...vendor, procurement_revision: 2 }, { status: 201 });
    }
    const documentsPath = /^\/api\/procurements\/([^/]+)\/documents$/.exec(path);
    if (documentsPath && init.method === "POST") {
      if (state.refuseUpload) return state.refuseUpload;
      const bytes = new Uint8Array(init.body as ArrayBuffer);
      uploads.push({ url, headers: init.headers as Record<string, string>, bytes });
      const replaces = query.get("replaces");
      const document: WireDocument = {
        id: `doc-${++sequence}`,
        procurement_id: documentsPath[1],
        vendor_id: query.get("vendor_id")!,
        role: "FORM_A5",
        original_filename: decodeURIComponent(
          (init.headers as Record<string, string>)["X-Document-Filename"],
        ),
        content_type: "application/pdf",
        byte_size: bytes.byteLength,
        sha256: HASH_A,
        uploaded_at: at(),
        uploaded_by: actor,
        superseded_by: null,
        removed_at: null,
        extraction: state.failExtraction
          ? {
              provider: "local",
              status: "FAILED",
              candidate: null,
              warnings: ["Form A5 belum dapat dibaca otomatis. Isi angka dari dokumen."],
              failure_code: "UNSUPPORTED_LAYOUT",
              created_at: at(),
            }
          : {
              provider: "local",
              status: "EXTRACTED",
              candidate: CANDIDATE,
              warnings: [],
              failure_code: null,
              created_at: at(),
            },
      };
      for (const old of documents) if (old.id === replaces) old.superseded_by = document.id;
      documents.push(document);
      return Response.json(document, { status: 201 });
    }
    if (path === "/api/form-a5/extractions" && init.method === "POST")
      return Response.json({ sha256: HASH_A, candidate: CANDIDATE, warnings: [] });
    if (path === "/api/procurements") return Response.json({ items: procurements });
    if (path === "/api/activities") return Response.json({ items: [] });
    if (path === "/api/documents") return Response.json({ items: documents });
    return refuse(404, "RESOURCE_NOT_FOUND");
  });
  return { procurements, documents, uploads, request, state };
}

function connect(
  backend: ReturnType<typeof fakeBackend>,
  onSessionEnd?: (reason: SessionEndReason) => void,
) {
  const server = createServerRuntime({
    client: createHttpClient({ request: backend.request, onSessionEnd }),
    modules: [procurementServerModule, documentsServerModule()],
  });
  const documents = createDocumentsUseCases({
    gateway: server.runtime.documents.gateway,
    processing: server.runtime.processing,
    prices: server.runtime.priceDeviation.gateway,
  });
  return { ...server, documents };
}

const file = (name = "Form A5 PT Contoh.pdf", bytes: Uint8Array = PDF) => ({
  name,
  size: bytes.byteLength,
  arrayBuffer: async () => bytes.slice().buffer,
});

async function procurementWithVendor(app: ReturnType<typeof connect>) {
  await app.reload();
  const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
  const vendor = await app.runtime.procurement.gateway.addVendor(procurement.id, "PT Contoh");
  return { procurement, vendor };
}

const documentsOf = (app: ReturnType<typeof connect>) =>
  app.runtime.documents.queries.getSnapshot().documents;

describe("Form A5 uploaded per Vendor", () => {
  it("sends the PDF to the server and opens the server's candidate for review", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const labels: string[] = [];

    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      (label) => labels.push(label),
    );

    expect(labels).toEqual(["Memeriksa berkas", "Membaca isi dokumen"]);
    const [sent] = backend.uploads;
    expect(sent.url).toBe(
      `/api/procurements/${procurement.id}/documents?role=FORM_A5&vendor_id=${vendor.id}`,
    );
    expect(sent.headers["Content-Type"]).toBe("application/pdf");
    expect(sent.headers["X-Document-Filename"]).toBe("Form%20A5%20PT%20Contoh.pdf");
    expect([...sent.bytes]).toEqual([...PDF]);
    expect(document).toMatchObject({
      id: backend.documents[0].id,
      procurementId: procurement.id,
      vendorId: vendor.id,
      sourceId: backend.documents[0].id,
      name: "Form A5 PT Contoh.pdf",
      kind: "FORM_A5",
      status: "REVIEW_REQUIRED",
      revision: 1,
      candidateVendorName: "PT Contoh",
      candidate: { hpb: "1000", hpj: "2000", knb: "50", tkdn_barang: "0.4", tkdn_jasa: "0.6" },
      reviewed: { hpb: "1000", hpj: "2000", knb: "50", tkdn_barang: "0.4", tkdn_jasa: "0.6" },
    });
    expect(document.sources[0]).toEqual({ field: "hpb", location: "Halaman 1", quote: "1.000" });
    expect(documentsOf(app).map((d) => d.id)).toEqual([document.id]);
    // The review page opens the original from the server.
    expect(app.documents.availableSources().find((s) => s.id === document.sourceId)).toEqual({
      id: document.id,
      name: "Form A5 PT Contoh.pdf",
      path: `/api/procurements/${procurement.id}/documents/${document.id}/content`,
      kind: "FORM_A5",
    });
  });

  it("is seen by another Akun and after a reload of the tab", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const uploaded = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );

    const other = connect(backend);
    await other.reload();
    expect(documentsOf(other)).toEqual([uploaded]);
  });

  it("lets the Evaluator type the five figures when the server could not read the PDF", async () => {
    const backend = fakeBackend();
    backend.state.failExtraction = true;
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    const blank = { hpb: "", hpj: "", knb: "", tkdn_barang: "", tkdn_jasa: "" };
    expect(document.candidate).toEqual(blank);
    expect(document.reviewed).toEqual(blank);
    expect(document.warnings).toEqual([
      "Form A5 belum dapat dibaca otomatis. Isi angka dari dokumen.",
    ]);

    const typed = { hpb: "1500", hpj: "500", knb: "10", tkdn_barang: "0.25", tkdn_jasa: "0.5" };
    const saved = await app.documents.saveReview({ document, values: typed, pairs: [] });
    expect(saved).toMatchObject({ status: "CONFIRMED", reviewed: typed });
  });

  it("keeps the browser-side review through a reload from the server, not a new tab", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    const corrected = { ...document.reviewed!, hpb: "1100" };
    await app.documents.saveReview({ document, values: corrected, pairs: [] });

    await app.reload();
    expect(documentsOf(app)[0]).toMatchObject({ status: "CONFIRMED", reviewed: corrected });
    // A new tab reads the server only: the review is not there yet.
    const fresh = connect(backend);
    await fresh.reload();
    expect(documentsOf(fresh)[0]).toMatchObject({
      status: "REVIEW_REQUIRED",
      reviewed: document.reviewed,
    });
  });

  it("refuses a file that is not a PDF without calling the server", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    await expect(
      app.documents.upload(
        {
          file: file("a.xlsx"),
          kind: "FORM_A5",
          procurementId: procurement.id,
          vendorId: vendor.id,
        },
        () => {},
      ),
    ).rejects.toThrow("Pilih berkas PDF untuk jenis dokumen ini.");
    expect(backend.uploads).toEqual([]);
  });

  it.each([
    ["ENCRYPTED_DOCUMENT", 422, "PDF terkunci. Unggah PDF tanpa kata sandi."],
    ["DOCUMENT_UNREADABLE", 422, "PDF rusak atau tidak dapat dibuka."],
    ["DOCUMENT_TOO_LARGE", 413, "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
    ["FORM_A5_EXISTS", 409, "Form A5 sudah tersedia. Gunakan penggantian dokumen vendor."],
  ])("shows the page's words when the server refuses with %s", async (code, status, message) => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    backend.state.refuseUpload = refuse(status, code);
    await expect(
      app.documents.upload(
        { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
        () => {},
      ),
    ).rejects.toThrow(message);
    expect(documentsOf(app)).toEqual([]);
  });
});

describe("Form A5 from the drop area", () => {
  const values = { hpb: "1000", hpj: "2000", knb: "50", tkdn_barang: "0.4", tkdn_jasa: "0.6" };
  async function ready(
    app: ReturnType<typeof connect>,
    vendorName: string,
    target?: IntakeItem["target"],
  ): Promise<IntakeItem> {
    const source = await app.runtime.intake.assets.prepare(file());
    const candidate = await app.runtime.intake.extraction.extract(file(), "request-1");
    return {
      id: "item-1",
      phase: "ready",
      source: { ...source, sha256: HASH_A },
      candidate,
      values: { ...values, hpb: "1200" },
      vendorName,
      acknowledged: true,
      ...(target ? { target } : {}),
    };
  }

  it("reads through the shared client and stores nothing", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const candidate = await app.runtime.intake.extraction.extract(file(), "request-1");
    expect(candidate).toMatchObject({ sha256: HASH_A, vendorName: "PT Contoh", values });
    const [url, init] = backend.request.mock.calls.at(-1)!;
    expect(url).toBe("/api/form-a5/extractions");
    expect(init.credentials).toBe("include");
    expect(backend.documents).toEqual([]);
  });

  it("creates a new Vendor on the server, then uploads the PDF to it", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
    const item = await ready(app, "PT Baru");

    const { documentId } = await app.runtime.intake.publication.publish(procurement.id, item);

    const vendor = backend.procurements[0].vendors[0];
    expect(vendor.name).toBe("PT Baru");
    expect(backend.uploads[0].url).toBe(
      `/api/procurements/${procurement.id}/documents?role=FORM_A5&vendor_id=${vendor.id}`,
    );
    expect(app.runtime.procurement.queries.getSnapshot().vendors).toEqual([
      {
        id: vendor.id,
        procurementId: procurement.id,
        name: "PT Baru",
        createdAt: vendor.created_at,
      },
    ]);
    // Reviewed in the drop area, so confirmed with the Evaluator's figures.
    expect(documentsOf(app)).toEqual([
      expect.objectContaining({
        id: documentId,
        vendorId: vendor.id,
        status: "CONFIRMED",
        acknowledged: true,
        reviewed: { ...values, hpb: "1200" },
      }),
    ]);
    // Another Akun sees the Vendor and the document.
    const other = connect(backend);
    await other.reload();
    expect(documentsOf(other).map((d) => d.id)).toEqual([documentId]);
  });

  it("replaces the current Form A5 of an existing Vendor", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const first = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    backend.documents[0].sha256 = "b".repeat(64);
    await app.reload();
    const target = app.runtime.intake.publication
      .existing(procurement.id)
      .find((v) => v.id === vendor.id)!;

    const { documentId } = await app.runtime.intake.publication.publish(
      procurement.id,
      await ready(app, "PT Contoh", target),
    );

    expect(backend.uploads[1].url).toContain(`&replaces=${first.id}`);
    expect(documentsOf(app).find((d) => d.id === first.id)?.supersededBy).toBe(documentId);
  });

  it("shows the Vendor it created when the upload after it fails", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
    backend.state.refuseUpload = refuse(409, "DUPLICATE_DOCUMENT");
    await expect(
      app.runtime.intake.publication.publish(procurement.id, await ready(app, "PT Baru")),
    ).rejects.toThrow("PDF identik sudah terdaftar.");
    expect(app.runtime.procurement.queries.getSnapshot().vendors.map((v) => v.name)).toEqual([
      "PT Baru",
    ]);
  });

  it("opens the 'Sesi berakhir' dialog when the session ended", async () => {
    const backend = fakeBackend();
    const ended = vi.fn();
    const app = connect(backend, ended);
    await app.reload();
    backend.state.sessionEnded = true;
    await expect(app.runtime.intake.extraction.extract(file(), "request-1")).rejects.toThrow(
      "Sesi berakhir. Masuk lagi, lalu ulangi.",
    );
    expect(ended).toHaveBeenCalledWith("SESSION_EXPIRED");
  });
});

describe("reading the server's document", () => {
  const wire = {
    id: "doc-1",
    procurement_id: "proc-1",
    vendor_id: "vendor-1",
    role: "FORM_A5",
    original_filename: "a.pdf",
    sha256: HASH_A,
    uploaded_at: "2026-11-23T00:00:00+00:00",
    superseded_by: null,
    removed_at: null,
    extraction: { candidate: CANDIDATE, warnings: [] },
  };

  it("skips documents of modules that are not on the server yet", () => {
    expect(readServerDocument({ ...wire, role: "OE" })).toBeUndefined();
  });

  it.each([
    { sha256: "not-a-hash" },
    { uploaded_at: "yesterday" },
    { extraction: { candidate: { ...CANDIDATE, hpb: figure("1,5") }, warnings: [] } },
    { extraction: { candidate: CANDIDATE, warnings: [1] } },
  ])("refuses an answer outside the contract: %o", (change) => {
    expect(() => readServerDocument({ ...wire, ...change })).toThrow();
  });
});
