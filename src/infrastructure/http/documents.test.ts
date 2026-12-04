// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule } from "./procurement";
import { createServerA5Extraction, documentsServerModule, readServerDocument } from "./documents";
import { createDocumentsUseCases } from "../../modules/documents/application/use-cases";
import { emptyA5 } from "../../modules/documents/domain/intake";
import type { IntakeItem } from "../../modules/documents/domain/intake";
import type { SessionEndReason } from "../../shared/kernel/session";
import { fakeStoredFiles } from "./testing/fake-stored-files";
import { createStoredFileSender } from "./stored-files";

const HASH_A = "a".repeat(64);
const PDF = new TextEncoder().encode("%PDF-1.7 synthetic");

const draft = {
  name: "Pengecatan Tangki",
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
  review: WireReview;
}

interface WireReview {
  revision: number;
  status: "REVIEW_REQUIRED" | "CONFIRMED";
  values: Record<string, string | null>;
  komponen_biaya: unknown;
  warnings: { id: string; message: string }[];
  verified_issue_ids: string[];
}

const plain = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    const raw = value as Record<string, unknown>;
    if ("value" in raw && "quote" in raw && "page" in raw) return raw.value;
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, plain(v)]));
  }
  return value;
};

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
  const commands: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const extractions: { headers: Record<string, string>; bytes: Uint8Array }[] = [];
  const state = {
    failExtraction: false,
    refuseUpload: undefined as Response | undefined,
    candidate: CANDIDATE as Record<string, unknown>,
    warnings: [] as string[],
    sessionEnded: false,
  };
  const stored = fakeStoredFiles();
  /** The PDF a route names as a stored upload (§23.5), or the server's refusal of the name. */
  const namedPdf = (init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    if (headers["Content-Type"] !== "application/json") return refuse(415, "UNSUPPORTED_DOCUMENT");
    const taken = stored.take(
      (JSON.parse(String(init.body)) as { stored_file: unknown }).stored_file,
    );
    return taken instanceof Response ? taken : new Uint8Array(taken);
  };
  let sequence = 0;
  const at = () => `2020-01-01T00:00:${String(++sequence).padStart(2, "0")}+00:00`;
  const actor = { account_id: "acc-1", name: "Dewi Evaluator" };
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    if (state.sessionEnded)
      return Response.json({ error_code: "SESSION_EXPIRED" }, { status: 401 });
    const part = stored.handle(url, init);
    if (part) return part;
    const [path, search = ""] = url.split("?");
    const query = new URLSearchParams(search);
    if (path === "/api/procurements" && init.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        name: string;
        function_name: string;
        category: string;
      };
      const created = {
        id: `proc-${++sequence}`,
        ...body,
        number: `PRC-2026-${String(sequence).padStart(3, "0")}`,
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
      if (state.refuseUpload) return state.refuseUpload.clone();
      const bytes = namedPdf(init);
      if (bytes instanceof Response) return bytes;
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
              candidate: state.candidate,
              warnings: state.warnings,
              failure_code: null,
              created_at: at(),
            },
        review: {
          revision: 1,
          status: "REVIEW_REQUIRED",
          values: Object.fromEntries(
            ["hpb", "hpj", "knb", "tkdn_barang", "tkdn_jasa"].map((key) => [
              key,
              state.failExtraction ? null : (state.candidate[key] as { value: string }).value,
            ]),
          ),
          komponen_biaya: state.failExtraction ? null : plain(state.candidate.komponen_biaya),
          warnings: (state.failExtraction
            ? ["Form A5 belum dapat dibaca otomatis. Isi angka dari dokumen."]
            : state.warnings
          ).map((message, index) => ({ id: `w${index + 1}`, message })),
          verified_issue_ids: [],
        },
      };
      for (const old of documents) if (old.id === replaces) old.superseded_by = document.id;
      documents.push(document);
      return Response.json(document, { status: 201 });
    }
    const documentPath =
      /^\/api\/procurements\/([^/]+)\/documents\/([^/]+)(\/review(?:\/confirmation)?)?$/.exec(path);
    if (documentPath) {
      const document = documents.find(
        (d) => d.id === documentPath[2] && d.procurement_id === documentPath[1],
      );
      if (!document) return refuse(404, "RESOURCE_NOT_FOUND");
      const review = document.review;
      const route = documentPath[3] ?? "";
      if (route === "/review" && (init.method ?? "GET") === "GET") return Response.json(review);
      if (document.removed_at) return refuse(409, "DOCUMENT_REMOVED");
      if (document.superseded_by) return refuse(409, "DOCUMENT_REPLACED");
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      commands.push({ method: init.method ?? "GET", path: url, body });
      const expected = Number(body.expected_revision ?? query.get("expected_revision"));
      if (expected !== review.revision) return refuse(409, "STALE_REVISION");
      if (route === "/review" && init.method === "PUT") {
        const values = body.values as Record<string, string>;
        if (
          JSON.stringify([values, body.komponen_biaya]) !==
          JSON.stringify([review.values, review.komponen_biaya])
        ) {
          review.values = values;
          review.komponen_biaya = body.komponen_biaya;
          review.revision += 1;
          review.status = "REVIEW_REQUIRED";
          review.verified_issue_ids = [];
        }
        return Response.json(document);
      }
      if (route === "/review/confirmation" && init.method === "POST") {
        const verified = body.verified_issue_ids as string[];
        if (review.warnings.some((w) => !verified.includes(w.id)))
          return refuse(422, "REVIEW_VERIFICATION_REQUIRED");
        review.status = "CONFIRMED";
        review.verified_issue_ids = verified;
        return Response.json(document);
      }
      if (route === "" && init.method === "DELETE") {
        document.removed_at = at();
        return Response.json(document);
      }
    }
    if (path === "/api/form-a5/extractions" && init.method === "POST") {
      const bytes = namedPdf(init);
      if (bytes instanceof Response) return bytes;
      extractions.push({ headers: init.headers as Record<string, string>, bytes });
      return Response.json({ sha256: HASH_A, candidate: CANDIDATE, warnings: [] });
    }
    if (path === "/api/procurements") return Response.json({ items: procurements });
    if (path === "/api/activities") return Response.json({ items: [] });
    if (path === "/api/documents") return Response.json({ items: documents });
    return refuse(404, "RESOURCE_NOT_FOUND");
  });
  return { procurements, documents, uploads, extractions, commands, request, state, stored };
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

/** Refusals of a stored upload not sent or not held whole. */
const NOT_WHOLE = [
  "UPLOAD_MISMATCH",
  "STORED_FILE_MISMATCH",
  "INVALID_UPLOAD_PART",
  "INVALID_UPLOAD_REQUEST",
  "INVALID_STORED_FILE",
  "STORED_FILE_INCOMPLETE",
];
const NOT_WHOLE_WORDS = "Berkas belum terkirim utuh. Coba lagi.";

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
    // The PDF went in parts as a stored upload; the upload names it, with the document's name.
    expect(sent.headers["Content-Type"]).toBe("application/json");
    expect(sent.headers["X-Document-Filename"]).toBe("Form%20A5%20PT%20Contoh.pdf");
    expect([...sent.bytes]).toEqual([...PDF]);
    const named = backend.request.mock.calls.find(([url]) => url === sent.url)![1];
    expect(JSON.parse(String(named.body))).toEqual({
      stored_file: { id: expect.any(String), sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    const start = backend.request.mock.calls.find(([url]) => url === "/api/stored-files")![1];
    expect(JSON.parse(String(start.body))).toMatchObject({ kind: "PDF", byte_size: PDF.length });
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

  it("keeps a correction and its confirmation on the server, for a new tab too", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    const corrected = { ...document.reviewed!, hpb: "1100" };
    const saved = await app.documents.saveReview({ document, values: corrected, pairs: [] });

    expect(saved).toMatchObject({ status: "CONFIRMED", revision: 2, reviewed: corrected });
    expect(backend.commands.map((c) => [c.method, c.path, c.body])).toEqual([
      [
        "PUT",
        `/api/procurements/${procurement.id}/documents/${document.id}/review`,
        { expected_revision: 1, values: corrected, komponen_biaya: null },
      ],
      [
        "POST",
        `/api/procurements/${procurement.id}/documents/${document.id}/review/confirmation`,
        { expected_revision: 2, verified_issue_ids: [] },
      ],
    ]);
    const fresh = connect(backend);
    await fresh.reload();
    expect(documentsOf(fresh)[0]).toMatchObject({
      status: "CONFIRMED",
      revision: 2,
      reviewed: corrected,
    });
  });

  it("verifies the server's warnings only when the Evaluator acknowledged them", async () => {
    const backend = fakeBackend();
    backend.state.warnings = ["Sub jumlah pada Form A5 tidak cocok; periksa angka."];
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    expect(document.warnings).toEqual(backend.state.warnings);

    await expect(app.documents.confirmReview(document, false)).rejects.toThrow(
      "Verifikasi seluruh peringatan sebelum konfirmasi.",
    );
    const confirmed = await app.documents.confirmReview(document, true);
    expect(confirmed).toMatchObject({ status: "CONFIRMED", acknowledged: true });
    expect(backend.commands.at(-1)?.body).toEqual({
      expected_revision: 1,
      verified_issue_ids: ["w1"],
    });
  });

  it("shows the conflict message and loads the winning version when another Akun saved first", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    const other = connect(backend);
    await other.reload();
    await other.documents.saveReview({
      document: documentsOf(other)[0],
      values: { ...document.reviewed!, knb: "70" },
      pairs: [],
    });

    await expect(
      app.documents.saveReview({
        document,
        values: { ...document.reviewed!, knb: "90" },
        pairs: [],
      }),
    ).rejects.toThrow("Data telah berubah. Buka kembali versi terbaru.");
    expect(documentsOf(app)[0]).toMatchObject({ revision: 2, reviewed: { knb: "70" } });
  });

  it("checks figures with the page's words before calling the server", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    await expect(
      app.documents.saveReview({
        document,
        values: { ...document.reviewed!, tkdn_barang: "1.5" },
        pairs: [],
      }),
    ).rejects.toThrow("Persentase harus berupa rasio 0 hingga 1.");
    expect(backend.commands).toEqual([]);
  });

  it("sends the Komponen Biaya table with Jumlah Nilai Penawaran as offer_total", async () => {
    const backend = fakeBackend();
    const line = (name: string, d: string, f: string, t: string) => ({
      name,
      domestic: figure(d),
      foreign: figure(f),
      total: figure(t),
    });
    const totals = (d: string, f: string, t: string) => ({
      domestic: figure(d),
      foreign: figure(f),
      total: figure(t),
    });
    backend.state.candidate = {
      ...CANDIDATE,
      hpb: figure("700"),
      hpj: figure("200"),
      komponen_biaya: {
        goods: [line("Material", "400", "300", "700")],
        services: [line("Tenaga Kerja", "200", "0", "200")],
        printed: {
          goods: totals("400", "300", "700"),
          services: totals("200", "0", "200"),
          combined: totals("600", "300", "900"),
          offer_total: figure("950"),
        },
      },
    };
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    const table = document.reviewed!.komponen_biaya!;
    expect(table.printed.offerTotal).toBe("950");
    const corrected = {
      ...document.reviewed!,
      komponen_biaya: {
        ...table,
        goods: [{ ...table.goods[0], domestic: "410" }],
      },
    };
    await app.documents.saveReview({ document, values: corrected, pairs: [] });

    const sent = backend.commands[0].body.komponen_biaya as {
      goods: { domestic: string }[];
      printed: Record<string, unknown>;
    };
    expect(sent.goods[0].domestic).toBe("410");
    expect(sent.printed.offer_total).toBe("950");
    expect(sent.printed).not.toHaveProperty("offerTotal");
    expect(documentsOf(app)[0].reviewed?.komponen_biaya?.goods[0].domestic).toBe("410");
  });

  it("removes a Form A5 on the server, which another tab sees", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    await app.documents.removeVendorDocument(procurement.id, document.id, document.revision);

    expect(backend.commands.at(-1)).toMatchObject({
      method: "DELETE",
      path: `/api/procurements/${procurement.id}/documents/${document.id}?expected_revision=1`,
    });
    const fresh = connect(backend);
    await fresh.reload();
    expect(documentsOf(fresh)[0].removedAt).toBeTruthy();
    await expect(fresh.documents.confirmReview(documentsOf(fresh)[0], true)).rejects.toThrow(
      "Dokumen ini telah dihapus.",
    );
  });

  it("leaves HEA to the server after a confirmation, with no calculation in the browser", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const hea = app.runtime.hea.gateway;
    // Preferensi stay in the browser here: this runtime has no HEA module.
    await hea.setPreferences(
      procurement.id,
      { preferensi_barang: "0.1", preferensi_jasa: "0.1" },
      0,
    );
    await hea.confirmPreferences(procurement.id, 1);
    const document = await app.documents.upload(
      { file: file(), kind: "FORM_A5", procurementId: procurement.id, vendorId: vendor.id },
      () => {},
    );
    await app.documents.saveReview({ document, values: document.reviewed!, pairs: [] });

    // The server recalculates in the confirmation's own request; the page sends nothing more.
    const calculate = backend.request.mock.calls.filter(([url]) =>
      url.startsWith(`/api/procurements/${procurement.id}/hea/`),
    );
    expect(calculate).toEqual([]);
    expect(documentsOf(app)[0].status).toBe("CONFIRMED");
    const snapshots = app.runtime.evaluations.queries.getSnapshot().snapshots;
    expect(snapshots.filter((s) => s.module === "HEA")).toEqual([]);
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

  it.each<[string, number, string]>([
    ["ENCRYPTED_DOCUMENT", 422, "PDF terkunci. Unggah PDF tanpa kata sandi."],
    ["DOCUMENT_UNREADABLE", 422, "PDF rusak atau tidak dapat dibuka."],
    ["DOCUMENT_TOO_LARGE", 413, "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
    ["FORM_A5_EXISTS", 409, "Form A5 sudah tersedia. Gunakan penggantian dokumen vendor."],
    ...NOT_WHOLE.map((code): [string, number, string] => [code, 409, NOT_WHOLE_WORDS]),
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
    expect(JSON.parse(String(init.body))).toEqual({
      stored_file: { id: expect.any(String), sha256: expect.any(String) },
    });
    expect(backend.extractions[0].headers["X-Document-Filename"]).toBe(
      "Form%20A5%20PT%20Contoh.pdf",
    );
    expect([...backend.extractions[0].bytes]).toEqual([...PDF]);
    expect(backend.documents).toEqual([]);
  });

  it("does not send a PDF read in the drop area again when it is published", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
    const item = await ready(app, "PT Baru");
    const parts = () =>
      backend.request.mock.calls.filter(([url]) => url.includes("/parts/")).length;
    const sentBefore = parts();

    await app.runtime.intake.publication.publish(procurement.id, item);

    expect(parts()).toBe(sentBefore);
    expect([...backend.uploads[0].bytes]).toEqual([...PDF]);
  });

  it("sends the PDF again once when the server swept it, then uploads it", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    const { procurement, vendor } = await procurementWithVendor(app);
    const pending = await app.runtime.processing.process(file(), "FORM_A5", () => undefined);
    const start = backend.request.getMockImplementation()!;
    let swept = false;
    backend.request.mockImplementation(async (url, init) => {
      // Swept between sending the PDF and naming it.
      if (!swept && url.includes("/documents?")) {
        swept = true;
        for (const { id } of backend.stored.files()) backend.stored.sweep(id);
      }
      return start(url, init);
    });

    await app.runtime.documents.gateway.uploadDocument({
      sourceId: pending.id,
      name: pending.name,
      kind: "FORM_A5",
      procurementId: procurement.id,
      vendorId: vendor.id,
    });

    const named = backend.request.mock.calls.filter(([url]) => url.includes("/documents?"));
    expect(named).toHaveLength(2);
    expect(backend.uploads).toHaveLength(1);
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
    // Reviewed in the drop area: the figures are saved, then confirmed, on the server.
    expect(backend.commands.map((c) => c.method)).toEqual(["PUT", "POST"]);
    expect(backend.commands[0].body.values).toEqual({ ...values, hpb: "1200" });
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

  it("counts the server's unread warning as seen for a Form A5 nothing could be read from", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const procurement = await app.runtime.procurement.gateway.createProcurement(draft);
    backend.state.failExtraction = true;
    const item = await ready(app, "PT Drive");
    // As a Folder Pengadaan file the server could not read: nothing read, the page says so.
    const unread = {
      ...item,
      candidate: { ...item.candidate!, values: emptyA5(), sources: [], warnings: [] },
      values,
      // No warning was listed on the page, so there was nothing to tick.
      acknowledged: false,
    };
    await app.runtime.intake.publication.publish(procurement.id, unread);
    expect(backend.commands.at(-1)?.body.verified_issue_ids).toEqual(["w1"]);
    expect(documentsOf(app)[0]).toMatchObject({ status: "CONFIRMED" });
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

  it.each(NOT_WHOLE)("tells %s in the page's words", async (code) => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const start = backend.request.getMockImplementation()!;
    backend.request.mockImplementation(async (url, init) =>
      url === "/api/form-a5/extractions" ? refuse(409, code) : start(url, init),
    );
    await expect(app.runtime.intake.extraction.extract(file(), "request-1")).rejects.toThrow(
      NOT_WHOLE_WORDS,
    );
  });

  it("refuses an empty PDF before sending it", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    const before = backend.request.mock.calls.length;
    await expect(
      app.runtime.intake.extraction.extract(file("Kosong.pdf", new Uint8Array()), "request-1"),
    ).rejects.toThrow("Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB.");
    expect(backend.request.mock.calls.length).toBe(before);
  });

  describe("time limit of the reading", () => {
    /** Resolves after `milliseconds`, or rejects when `signal` aborts first. */
    const later = (milliseconds: number, signal?: AbortSignal | null) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, milliseconds);
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    /**
     * Moves the fake clock on a second at a time; between seconds the real event loop turns, so
     * the PDF's SHA-256 is found as in a browser.
     */
    async function pass(seconds: number) {
      for (let i = 0; i < seconds; i++) {
        await new Promise((resolve) => setImmediate(resolve));
        await vi.advanceTimersByTimeAsync(1000);
      }
    }
    function slowServer(partSeconds: number, readingSeconds: number) {
      const stored = fakeStoredFiles();
      const request = vi.fn(async (url: string, init: RequestInit) => {
        if (url.includes("/parts/")) await later(partSeconds * 1000, init.signal);
        const handled = stored.handle(url, init);
        if (handled) return handled;
        await later(readingSeconds * 1000, init.signal);
        return Response.json({ sha256: HASH_A, candidate: CANDIDATE, warnings: [] });
      });
      const client = createHttpClient({ request });
      return createServerA5Extraction(client, {
        sender: createStoredFileSender(client, { partBytes: 1024 }),
      });
    }

    it("counts only the reading after the PDF is stored", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        // Two parts of 40 s each, then a reading of 30 s: 110 s in all.
        const extraction = slowServer(40, 30);
        const read = extraction.extract(file("A5.pdf", new Uint8Array(1500)), "request-1");
        await pass(110);
        await expect(read).resolves.toMatchObject({ vendorName: "PT Contoh" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("stops a reading longer than 60 s", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const extraction = slowServer(0, 90);
        const read = extraction.extract(file("A5.pdf", new Uint8Array(1500)), "request-1");
        const failed = expect(read).rejects.toThrow(
          "Pembacaan PDF melewati batas waktu. Coba lagi.",
        );
        await pass(61);
        await failed;
      } finally {
        vi.useRealTimers();
      }
    });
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
    review: {
      revision: 1,
      status: "REVIEW_REQUIRED",
      values: { hpb: "1000", hpj: "2000", knb: "50", tkdn_barang: "0.4", tkdn_jasa: "0.6" },
      komponen_biaya: null,
      warnings: [],
    },
  };

  it("reads any figure the page lets the Evaluator type", () => {
    const long = "9".repeat(50) + "." + "1".repeat(20);
    const read = readServerDocument({
      ...wire,
      review: { ...wire.review, values: { ...wire.review.values, hpb: long } },
    });
    expect(read?.review.values.hpb).toBe(long);
  });

  it("skips documents of modules that are not on the server yet", () => {
    expect(readServerDocument({ ...wire, role: "OE" })).toBeUndefined();
  });

  it.each([
    { sha256: "not-a-hash" },
    { uploaded_at: "yesterday" },
    { extraction: { candidate: { ...CANDIDATE, hpb: figure("1,5") }, warnings: [] } },
    { extraction: { candidate: CANDIDATE, warnings: [1] } },
    { review: null },
    { review: { ...wire.review, status: "DONE" } },
    { review: { ...wire.review, revision: 0 } },
    { review: { ...wire.review, values: { ...wire.review.values, tkdn_jasa: "60" } } },
    { review: { ...wire.review, values: { ...wire.review.values, hpb: 1000 } } },
  ])("refuses an answer outside the contract: %o", (change) => {
    expect(() => readServerDocument({ ...wire, ...change })).toThrow();
  });
});
