import type {
  DocumentsGateway,
  DocumentProcessing,
} from "../../modules/documents/application/ports";
import type {
  A5ExtractionPort,
  A5PublicationPort,
  IntakeAssets,
} from "../../modules/documents/application/intake-ports";
import type { A5Candidate } from "../../modules/documents/domain/intake";
import { emptyA5, intakeWarnings } from "../../modules/documents/domain/intake";
import { formA5Warnings, reconciledA5Values } from "../../modules/documents/domain/cost-components";
import type { BinarySource } from "../../shared/kernel/binary-source";
import { DomainError, copy } from "../../shared/kernel/validation";
import { toDocument } from "../local/documents/document-mapping";
import { refreshHEA } from "../local/evaluations/hea";
import { createA5Publication, planA5Publication } from "../local/intake/intake-publication";
import type { LocalDocumentRecord, LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { readA5Candidate, readCandidate } from "./a5-intelligence";
import { ServerError, type HttpClient } from "./client";
import type { ServerModule } from "./server-module";

const MAX_BYTES = 10 * 1024 * 1024;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 1000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
function time(value: unknown) {
  const at = text(value, 64);
  if (Number.isNaN(Date.parse(at))) throw new Error("Invalid time");
  return at;
}
const optional = <T>(value: unknown, read: (value: unknown) => T) =>
  value === null || value === undefined ? undefined : read(value);

/** A Form A5 as the server keeps it: the original file's identity and its extraction candidate. */
export interface ServerDocument {
  id: string;
  procurementId: string;
  vendorId: string;
  name: string;
  sha256: string;
  uploadedAt: string;
  supersededBy?: string;
  removedAt?: string;
  /** Blank figures when the extraction failed; the Evaluator types them. */
  candidate: Omit<A5Candidate, "sha256">;
}

export function readServerDocument(value: unknown): ServerDocument | undefined {
  const raw = object(value);
  // OE and Rincian Penawaran are not kept on the server yet.
  if (raw.role !== "FORM_A5") return undefined;
  const sha256 = text(raw.sha256, 64);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid hash");
  const extraction = optional(raw.extraction, object);
  const warnings = extraction?.warnings ?? [];
  if (!Array.isArray(warnings) || warnings.some((w) => typeof w !== "string"))
    throw new Error("Invalid warnings");
  const read =
    extraction?.candidate === null || extraction?.candidate === undefined
      ? { vendorName: "", values: emptyA5(), sources: [], warnings: warnings as string[] }
      : readA5Candidate(extraction.candidate, warnings as string[]);
  const supersededBy = optional(raw.superseded_by, (v) => text(v, 64));
  const removedAt = optional(raw.removed_at, time);
  return {
    id: text(raw.id, 64),
    procurementId: text(raw.procurement_id, 64),
    vendorId: text(raw.vendor_id, 64),
    name: text(raw.original_filename, 255),
    sha256,
    uploadedAt: time(raw.uploaded_at),
    ...(supersededBy ? { supersededBy } : {}),
    ...(removedAt ? { removedAt } : {}),
    candidate: read,
  };
}

function readDocuments(value: unknown) {
  const items = object(value).items;
  if (!Array.isArray(items)) throw new Error("Invalid list");
  return items.flatMap((item) => {
    const document = readServerDocument(item);
    return document ? [document] : [];
  });
}

/**
 * The review of a Form A5 stays in the browser until it moves to the server: revision, status,
 * reviewed figures and their acknowledgement, and a removal. These survive a reload from the
 * server, but not a reload of the tab.
 */
type ReviewState = Pick<
  LocalDocumentRecord,
  "revision" | "status" | "reviewed" | "acknowledged" | "warnings" | "removedAt"
>;

function reviewOf(record: LocalDocumentRecord): ReviewState {
  return {
    revision: record.revision,
    status: record.status,
    reviewed: record.reviewed,
    acknowledged: record.acknowledged,
    warnings: record.warnings,
    ...(record.removedAt ? { removedAt: record.removedAt } : {}),
  };
}

export function toLocalRecord(
  document: ServerDocument,
  review?: Partial<ReviewState>,
): LocalDocumentRecord {
  const values = copy(document.candidate.values);
  const removedAt = document.removedAt ?? review?.removedAt;
  return {
    id: document.id,
    procurementId: document.procurementId,
    vendorId: document.vendorId,
    // The server's document id names the original file the review page opens.
    fixtureId: document.id,
    sha256: document.sha256,
    candidateVendorName: document.candidate.vendorName,
    name: document.name,
    kind: "FORM_A5",
    uploadedAt: document.uploadedAt,
    revision: review?.revision ?? 1,
    status: review?.status ?? "REVIEW_REQUIRED",
    ...(document.supersededBy ? { supersededBy: document.supersededBy } : {}),
    ...(removedAt ? { removedAt } : {}),
    candidate: values,
    reviewed: review?.reviewed ?? reconciledA5Values(copy(values)),
    warnings: review?.warnings ?? formA5Warnings(document.candidate.warnings, values),
    acknowledged: review?.acknowledged ?? false,
    sources: copy(document.candidate.sources),
    groups: [],
    pairs: [],
    published: false,
  };
}

/**
 * Puts the server's Form A5 documents into the browser store, newest first, keeping each one's
 * browser-side review. Documents other modules still keep in the browser stay as they are.
 */
export function mergeServerDocuments(state: LocalState, documents: readonly ServerDocument[]) {
  const previous = new Map(state.documents.map((d) => [d.id, d]));
  state.documents = [
    ...[...documents].reverse().map((document) => {
      const local = previous.get(document.id);
      return toLocalRecord(document, local ? reviewOf(local) : undefined);
    }),
    // Every Form A5 comes from the server; OE, Penawaran and Bank Data documents do not yet.
    ...state.documents.filter((d) => d.kind !== "FORM_A5"),
  ];
}

/** Where the page opens a document's original file. */
export const originalPath = (baseUrl: string, procurementId: string, documentId: string) =>
  `${baseUrl.replace(/\/$/, "")}/procurements/${encodeURIComponent(procurementId)}/documents/${encodeURIComponent(documentId)}/content`;

/** The page's own words for refused uploads; other refusals keep the shared client's text. */
const MESSAGES: Record<string, [code: string, message: string]> = {
  DOCUMENT_TOO_LARGE: ["TOO_LARGE", "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
  EMPTY_DOCUMENT: ["TOO_LARGE", "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
  UNSUPPORTED_DOCUMENT: ["UNSUPPORTED", "Pilih berkas PDF untuk jenis dokumen ini."],
  DOCUMENT_TYPE_MISMATCH: ["UNSUPPORTED", "Berkas bukan PDF yang valid."],
  DOCUMENT_UNREADABLE: ["UNREADABLE", "PDF rusak atau tidak dapat dibuka."],
  DOCUMENT_LIMIT_EXCEEDED: ["UNREADABLE", "PDF melebihi batas yang dapat dibaca."],
  ENCRYPTED_DOCUMENT: ["UNREADABLE", "PDF terkunci. Unggah PDF tanpa kata sandi."],
  INVALID_DOCUMENT_FILENAME: ["UNSUPPORTED", "Nama berkas tidak dapat dipakai. Ganti nama berkas."],
  FORM_A5_EXISTS: ["DUPLICATE", "Form A5 sudah tersedia. Gunakan penggantian dokumen vendor."],
  DUPLICATE_DOCUMENT: ["DUPLICATE", "PDF identik sudah terdaftar."],
  STALE_REVISION: [
    "STALE_REVISION",
    "A5 vendor telah berubah. Pilih kembali dokumen yang digunakan.",
  ],
  VENDOR_NOT_FOUND: ["VENDOR_REQUIRED", "Pilih vendor pemilik dokumen."],
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  DUPLICATE_VENDOR: ["DUPLICATE", "Vendor sudah terdaftar. Pilih A5 yang digunakan."],
  DOCUMENT_STORAGE_FAILED: ["STORAGE", "Berkas belum dapat disimpan. Coba lagi."],
};
function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  return known ? new ServerError(known[0], known[1], error.status, error.issues) : error;
}

async function pdfBytes(file: BinarySource) {
  if (!file.name.toLowerCase().endsWith(".pdf"))
    throw new DomainError("UNSUPPORTED", "Pilih berkas PDF untuk jenis dokumen ini.");
  if (file.size <= 0 || file.size > MAX_BYTES)
    throw new DomainError("TOO_LARGE", "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB.");
  return file.arrayBuffer();
}

/** Sends one PDF to a Vendor of a Pengadaan; the server reads it and keeps the original. */
function uploadFormA5(
  client: HttpClient,
  input: {
    procurementId: string;
    vendorId: string;
    name: string;
    bytes: ArrayBuffer;
    replaces?: string;
  },
) {
  const query = new URLSearchParams({ role: "FORM_A5", vendor_id: input.vendorId });
  if (input.replaces) query.set("replaces", input.replaces);
  return client
    .request(`/procurements/${encodeURIComponent(input.procurementId)}/documents?${query}`, {
      method: "POST",
      body: input.bytes,
      headers: {
        "Content-Type": "application/pdf",
        "X-Document-Filename": encodeURIComponent(input.name),
      },
      read: (value) => {
        const document = readServerDocument(value);
        if (!document) throw new Error("Not a Form A5");
        return document;
      },
    })
    .catch((error: unknown) => {
      throw explained(error);
    });
}

/** Writes a document the server answered with, when a reload has not brought it in yet. */
function keep(
  store: LocalStore,
  document: ServerDocument,
  review?: Partial<ReviewState>,
  replaced?: string,
) {
  store.transaction(() => {
    const index = store.state.documents.findIndex((d) => d.id === document.id);
    const local = index >= 0 ? store.state.documents[index] : undefined;
    const record = toLocalRecord(document, { ...(local ? reviewOf(local) : {}), ...review });
    if (index >= 0) store.state.documents[index] = record;
    else store.state.documents.unshift(record);
    const old = store.state.documents.find((d) => d.id === replaced);
    if (old && !old.supersededBy) old.supersededBy = document.id;
    store.emit();
  });
  return store.state.documents.find((d) => d.id === document.id)!;
}

/**
 * Per-Vendor upload in the server runtime. `process` checks the PDF and holds its bytes; the
 * gateway's `uploadDocument` sends them. Other kinds of document keep their browser services.
 */
export function createServerUploads(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  base: { processing: DocumentProcessing; gateway: DocumentsGateway },
  baseUrl = "/api",
) {
  const pending = new Map<string, { name: string; bytes: ArrayBuffer }>();
  let sequence = 0;
  const processing: DocumentProcessing = {
    async process(file, kind, onProgress) {
      if (kind !== "FORM_A5") return base.processing.process(file, kind, onProgress);
      onProgress("Memeriksa berkas");
      const bytes = await pdfBytes(file);
      const id = `server-upload-${++sequence}`;
      pending.set(id, { name: file.name, bytes });
      onProgress("Membaca isi dokumen");
      return { id, name: file.name, path: "", kind };
    },
    availableSources: () => [
      ...base.processing.availableSources(),
      ...store.state.documents
        .filter((d) => d.kind === "FORM_A5" && d.fixtureId === d.id)
        .map((d) => ({
          id: d.id,
          name: d.name,
          path: originalPath(baseUrl, d.procurementId, d.id),
          kind: "FORM_A5" as const,
        })),
    ],
  };
  const gateway: DocumentsGateway = {
    ...base.gateway,
    async uploadDocument(input) {
      if (input.kind !== "FORM_A5") return base.gateway.uploadDocument(input);
      const file = pending.get(input.sourceId);
      pending.delete(input.sourceId);
      if (!file) throw new DomainError("UNSUPPORTED", "Pilih berkas kembali.");
      store.proc(input.procurementId);
      if (
        !input.vendorId ||
        !store.state.vendors.some(
          (v) => v.id === input.vendorId && v.procurementId === input.procurementId,
        )
      )
        throw new DomainError("VENDOR_REQUIRED", "Pilih vendor pemilik dokumen.");
      const document = await uploadFormA5(client, {
        procurementId: input.procurementId,
        vendorId: input.vendorId,
        name: input.name,
        bytes: file.bytes,
      });
      await reload().catch(() => undefined);
      return toDocument(copy(keep(store, document)));
    },
  };
  return { processing, gateway };
}

/**
 * Publishing a reviewed Form A5 from the drop area in the server runtime: a new Vendor is created
 * on the server, then the PDF is uploaded to it. The reviewed figures stay in the browser until
 * review moves to the server.
 */
export function createServerA5Publication(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  assets: IntakeAssets,
): A5PublicationPort {
  const local = createA5Publication(store);
  return {
    existing: local.existing,
    async publish(procurementId, entry) {
      const { existing, current } = planA5Publication(store, procurementId, entry);
      const bytes = await assets.file(entry.source.id).arrayBuffer();
      const vendor =
        existing ??
        (await client
          .request(`/procurements/${encodeURIComponent(procurementId)}/vendors`, {
            method: "POST",
            body: { name: entry.vendorName.trim() },
            read: (value) => ({ id: text(object(value).id, 64) }),
          })
          .catch((error: unknown) => {
            throw explained(error);
          }));
      let document: ServerDocument;
      try {
        document = await uploadFormA5(client, {
          procurementId,
          vendorId: vendor.id,
          name: entry.source.name,
          bytes,
          ...(current ? { replaces: current.id } : {}),
        });
      } catch (error) {
        // A Vendor created just now stays on the server; show it so the next try can target it.
        if (!existing) await reload().catch(() => undefined);
        throw error;
      }
      await reload().catch(() => undefined);
      keep(
        store,
        document,
        {
          status: "CONFIRMED",
          reviewed: copy(entry.values),
          acknowledged: entry.acknowledged,
          warnings: intakeWarnings(entry),
        },
        current?.id,
      );
      store.transaction(() => {
        const name = store.state.vendors.find((v) => v.id === vendor.id)?.name ?? entry.vendorName;
        store.event({
          procurementId,
          module: "PROCUREMENT",
          type: "CONFIRMED",
          summary: `${existing ? "Form A5 diganti" : "Vendor dan Form A5 ditambahkan"}: ${name}`,
        });
        try {
          refreshHEA(store, procurementId);
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
        }
        store.emit();
      });
      return { documentId: document.id };
    },
  };
}

const EXTRACTION_MESSAGES: Record<string, string> = {
  DOCUMENT_TOO_LARGE: "Ukuran PDF maksimal 10 MiB.",
};

/** Reads a Form A5 from the drop area through the shared client, so an ended session is noticed. */
export function createServerA5Extraction(client: HttpClient, timeout = 60000): A5ExtractionPort {
  const controllers = new Map<string, AbortController>();
  return {
    cancel: (requestId) => controllers.get(requestId)?.abort(),
    async extract(file, requestId) {
      const controller = new AbortController();
      controllers.set(requestId, controller);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeout);
      try {
        const bytes = await file.arrayBuffer();
        if (controller.signal.aborted) throw new Error("Cancelled");
        return await client.request("/form-a5/extractions", {
          method: "POST",
          body: bytes,
          headers: {
            "Content-Type": "application/pdf",
            "X-Document-Filename": encodeURIComponent(file.name),
          },
          signal: controller.signal,
          read: readCandidate,
        });
      } catch (error) {
        if (error instanceof ServerError) {
          if (error.code === "INVALID_RESPONSE")
            throw new DomainError(
              "INVALID_EXTRACTION",
              "Hasil ekstraksi tidak valid. Coba lagi atau gunakan tambah vendor manual.",
            );
          const known = EXTRACTION_MESSAGES[error.code] ?? (MESSAGES[error.code]?.[1] as string);
          throw known ? new DomainError("EXTRACTION_FAILED", known) : error;
        }
        throw new DomainError(
          "EXTRACTION_FAILED",
          timedOut
            ? "Pembacaan PDF melewati batas waktu. Coba lagi."
            : "Ekstraksi belum berhasil. Pastikan backend aktif lalu coba lagi.",
        );
      } finally {
        clearTimeout(timer);
        controllers.delete(requestId);
      }
    },
  };
}

/**
 * Form A5 documents live on the server: per-Vendor upload, drop-area publication and reading,
 * and the original file the review page opens. Review and confirmation stay in the browser.
 */
export function documentsServerModule(baseUrl = "/api"): ServerModule {
  return {
    async load(client) {
      const documents = await client.request("/documents", { read: readDocuments });
      return (state) => mergeServerDocuments(state, documents);
    },
    connect(services, { client, store, reload }) {
      const uploads = createServerUploads(
        client,
        store,
        reload,
        { processing: services.processing, gateway: services.documentsGateway },
        baseUrl,
      );
      return {
        ...services,
        processing: uploads.processing,
        documentsGateway: uploads.gateway,
        intake: {
          ...services.intake,
          extraction: createServerA5Extraction(client),
          publication: createServerA5Publication(client, store, reload, services.intake.assets),
        },
      };
    },
  };
}
