import type { HistoricalPricesGateway } from "../../modules/historical-prices/application/ports";
import { assertPublishable } from "../../modules/historical-prices/domain/publication";
import type { Estimate, HistoricalItem } from "../../modules/historical-prices/domain/models";
import {
  aidKey,
  unitPriceAidOf,
  type AidRequest,
  type UnitPriceAid,
} from "../../modules/historical-prices/domain/oe-workspace-prices";
import type { DocumentSource } from "../../modules/documents/application/ports";
import { WORKBOOK_EXTENSIONS, type BinarySource } from "../../shared/kernel/binary-source";
import { requireFungsi } from "../../shared/kernel/fungsi";
import { DomainError, copy, requireText } from "../../shared/kernel/validation";
import { toDocument } from "../local/documents/document-mapping";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import type { LocalDocumentRecord, LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import { createServerHistoricalDrive } from "./bank-drive";
import type { ServerModule } from "./server-module";
import {
  INVALID_FILE,
  READING_PROGRESS,
  SHARED_UPLOAD_MESSAGES,
  SPREADSHEET_MAX_BYTES,
  chosenSheet,
  serverReader,
} from "./spreadsheets";
import { createStoredFileSender } from "./stored-files";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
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
/** Text as the OE prints it, which may be empty. */
function printed(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw new Error("Invalid text");
  return value;
}
function count(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0)
    throw new Error("Invalid count");
  return value;
}
const DECIMAL = /^-?\d+(?:\.\d+)?$/;
/** Decimal text, or nothing for an empty price. */
function money(value: unknown) {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string" || !DECIMAL.test(value)) throw new Error("Invalid money");
  return value;
}
const optionalText = (value: unknown, max = 1000) =>
  value === null || value === undefined ? undefined : text(value, max);
/** A yes or no the server may leave out, as an older server does: then no. */
function flag(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value !== "boolean") throw new Error("Invalid flag");
  return value;
}

const STATUSES = ["DRAFT", "CONFIRMED", "PUBLISHED"] as const;
type HistoricalStatus = (typeof STATUSES)[number];

/** An OE Historis as the server sends it; `items` come with the single-document answer. */
export interface ServerHistoricalDocument {
  id: string;
  filename: string;
  sha256: string;
  warnings: string[];
  functionName?: string;
  period?: string;
  status: HistoricalStatus;
  revision: number;
  acknowledged: boolean;
  uploadedAt: string;
}
export interface ServerHistoricalItem {
  description: string;
  unit: string;
  material?: string;
  services?: string;
  location: string;
  /** The "Perlu dicek" reasons of the server's reader on its row. */
  checks?: string[];
}
export type ServerHistoricalDetail = ServerHistoricalDocument & { items: ServerHistoricalItem[] };

export function readHistoricalDocument(value: unknown): ServerHistoricalDocument {
  const raw = object(value);
  const functionName = optionalText(raw.function_name, 200);
  const period = optionalText(raw.period, 16);
  const status = raw.status as HistoricalStatus;
  if (!STATUSES.includes(status)) throw new Error("Invalid status");
  const revision = count(raw.revision);
  if (revision < 1) throw new Error("Invalid revision");
  if (typeof raw.acknowledged !== "boolean") throw new Error("Invalid acknowledgement");
  return {
    id: text(raw.id, 64),
    filename: text(raw.filename, 1024),
    sha256: text(raw.sha256, 64),
    warnings: list(raw.warnings).map((w) => printed(w, 1000)),
    ...(functionName ? { functionName } : {}),
    ...(period ? { period } : {}),
    status,
    revision,
    acknowledged: raw.acknowledged,
    uploadedAt: time(raw.uploaded_at),
  };
}

function readItem(value: unknown): ServerHistoricalItem {
  const raw = object(value);
  const material = money(raw.material);
  const services = money(raw.services);
  const checks = raw.checks === undefined ? [] : list(raw.checks);
  const reasons = [...new Set(checks.map((check) => text(object(check).reason, 200)))];
  return {
    description: printed(raw.description, 5000),
    unit: text(raw.unit),
    ...(material === undefined ? {} : { material }),
    ...(services === undefined ? {} : { services }),
    location: typeof raw.location === "string" ? raw.location : "",
    ...(reasons.length ? { checks: reasons } : {}),
  };
}

export function readHistoricalDetail(value: unknown): ServerHistoricalDetail {
  return { ...readHistoricalDocument(value), items: list(object(value).items).map(readItem) };
}

/** A Referensi Historis of an estimate, from an OE Historis or a confirmed OE Pengadaan. */
export function readReference(value: unknown): HistoricalItem {
  const raw = object(value);
  const material = money(raw.material);
  const service = money(raw.services);
  // Decimal text like a price; null, or a server that does not send it yet, leaves it out.
  const volume = money(raw.volume);
  const group = raw.group === null || raw.group === undefined ? "" : printed(raw.group, 5000);
  if (raw.source !== "HISTORICAL_OE" && raw.source !== "PROCUREMENT_OE")
    throw new Error("Invalid source");
  return {
    id: text(raw.id, 200),
    documentId: text(raw.document_id, 64),
    documentName: text(raw.document_name, 1024),
    description: printed(raw.description, 5000),
    functionName: text(raw.function_name, 200),
    period: text(raw.period, 16),
    unit: text(raw.unit),
    ...(volume === undefined ? {} : { volume }),
    // A Kelompok printed blank is as good as none.
    ...(group.trim() ? { group } : {}),
    ...(material === undefined ? {} : { material }),
    ...(service === undefined ? {} : { service }),
    source: typeof raw.location === "string" ? raw.location : "",
    comparable: false,
  };
}

/** A Bantuan Estimasi as the server answers it, Acuan Mirip included. */
interface ServerEstimate {
  /** The references of the price: the words' and, once used, the Acuan Mirip. */
  references: HistoricalItem[];
  /** The Acuan Mirip among `references`. */
  similarIds: string[];
  /** Acuan Mirip found and not used yet. */
  similarCandidates: HistoricalItem[];
  /** The search by meaning failed. */
  similarUnavailable: boolean;
  price?: Omit<
    Estimate,
    "id" | "description" | "unit" | "quantity" | "referenceIds" | "similarIds" | "createdAt"
  >;
}
export function readEstimate(value: unknown): ServerEstimate {
  const raw = object(value);
  const marked = list(raw.references).map((reference) => ({
    item: readReference(reference),
    similar: flag(object(reference).similar),
  }));
  const references = marked.map(({ item }) => item);
  const similar = {
    similarIds: marked.filter((reference) => reference.similar).map(({ item }) => item.id),
    similarCandidates:
      raw.similar_candidates === null || raw.similar_candidates === undefined
        ? []
        : list(raw.similar_candidates).map(readReference),
    similarUnavailable: flag(raw.similar_unavailable),
  };
  const figures = [
    raw.material_unit_price,
    raw.services_unit_price,
    raw.unit_price,
    raw.material_total,
    raw.services_total,
    raw.total,
  ].map(money);
  if (figures.some((f) => f === undefined)) {
    if (figures.some((f) => f !== undefined) || references.length)
      throw new Error("Incomplete estimate");
    return { references, ...similar };
  }
  const [material, service, unitPrice, totalMaterial, totalService, total] = figures as string[];
  return {
    references,
    ...similar,
    price: { material, service, unitPrice, totalMaterial, totalService, total },
  };
}

interface ServerSummary {
  referenceCount: number;
  units: string[];
}
function readSummary(value: unknown): ServerSummary {
  const raw = object(value);
  return { referenceCount: count(raw.reference_count), units: list(raw.units).map((u) => text(u)) };
}

/** The pages' record of an OE Historis: Draft, Terkonfirmasi or Dipublikasikan as the server says. */
export function toHistoricalRecord(document: ServerHistoricalDetail): LocalDocumentRecord {
  const historicalItems = document.items.map((item, index): HistoricalItem => ({
    id: `${document.id}-item-${index}`,
    documentId: document.id,
    documentName: document.filename,
    description: item.description,
    functionName: document.functionName ?? "",
    period: document.period ?? "",
    unit: item.unit,
    ...(item.material === undefined ? {} : { material: item.material }),
    ...(item.services === undefined ? {} : { service: item.services }),
    source: item.location,
    comparable: false,
    ...(item.checks ? { checks: [...item.checks] } : {}),
  }));
  return {
    id: document.id,
    procurementId: "",
    kind: "HISTORICAL_OE",
    // The server's document id names the original file "Lihat sumber" opens.
    fixtureId: document.id,
    sha256: document.sha256,
    name: document.filename,
    uploadedAt: document.uploadedAt,
    revision: document.revision,
    status: document.status === "DRAFT" ? "REVIEW_REQUIRED" : "CONFIRMED",
    warnings: [...document.warnings],
    acknowledged: document.acknowledged,
    sources: historicalItems.map((item) => ({
      field: item.id,
      location: item.source,
      quote: `${item.description} · ${item.unit}`,
    })),
    groups: [],
    pairs: [],
    published: document.status === "PUBLISHED",
    historicalItems,
    ...(document.functionName ? { functionName: document.functionName } : {}),
    ...(document.period ? { period: document.period } : {}),
  };
}

/** At most this many Bantuan Estimasi requests run at once for an OE Workspace. */
const AID_REQUESTS = 4;

/**
 * What the Referensi Historis on the server depend on, as far as this page knows: their count and
 * every OE Historis and OE Pengadaan with its revision. A change forgets the known Bantuan Estimasi.
 */
function bankVersion(state: LocalState) {
  return JSON.stringify([
    state.bankSummary?.referenceCount,
    state.documents
      .filter((d) => d.kind === "HISTORICAL_OE" || d.kind === "OE")
      .map((d) => [d.id, d.revision, d.status, d.published, d.removedAt, d.supersededBy]),
  ]);
}

/**
 * Bantuan Estimasi per satuan for OE Workspace from the server's `/bank/estimate`, the Kalkulator's
 * own rule and references. One request per uraian and satuan, a few at a time, each kept until
 * Bank Data OE changes, so an OE of hundreds of Items asks only for what is new.
 */
export function createUnitPriceAids(client: HttpClient, store: LocalStore) {
  let version = "";
  const known = new Map<string, Promise<UnitPriceAid>>();
  const waiting: (() => void)[] = [];
  let running = 0;
  const limited = <T>(task: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        running++;
        task()
          .then(resolve, reject)
          .finally(() => {
            running--;
            waiting.shift()?.();
          });
      };
      if (running < AID_REQUESTS) run();
      else waiting.push(run);
    });
  const ask = (request: AidRequest) =>
    limited(() =>
      client.request("/bank/estimate", {
        method: "POST",
        body: {
          description: request.description,
          unit: request.unit,
          quantity: "1",
          use_similar: request.useSimilar ?? false,
        },
        read: readEstimate,
      }),
    ).then(unitPriceAidOf);
  return (requests: readonly AidRequest[]): Promise<UnitPriceAid[]> => {
    const now = bankVersion(store.state);
    if (now !== version) {
      version = now;
      known.clear();
    }
    return Promise.all(
      requests.map((request) => {
        const key = aidKey(request);
        let aid = known.get(key);
        if (!aid) {
          const forget = () => {
            if (known.get(key) === aid) known.delete(key);
          };
          aid = ask(request).then(
            (found) => {
              // A search by meaning that failed may work next time.
              if (found.similarUnavailable) forget();
              return found;
            },
            (error: unknown) => {
              // A failed request is asked again next time.
              forget();
              throw explained(error);
            },
          );
          known.set(key, aid);
        }
        return aid;
      }),
    );
  };
}

/** The page's own words, as in the mock runtime, for what the server refused. */
const MESSAGES: Record<string, [code: string, message: string]> = {
  ALREADY_IN_BANK: ["DUPLICATE", "Sudah ada di Bank Data OE."],
  DOCUMENT_TOO_LARGE: ["INVALID_FILE", INVALID_FILE.OE],
  EMPTY_DOCUMENT: ["INVALID_FILE", INVALID_FILE.OE],
  UNSUPPORTED_DOCUMENT: ["INVALID_FILE", INVALID_FILE.OE],
  FUNGSI_UNKNOWN: ["REQUIRED", "Pilih Fungsi."],
  INVALID_PERIOD: ["INVALID_PERIOD", "Periode harus berupa tahun empat digit."],
  METADATA_REQUIRED: ["CONFIRMATION_REQUIRED", "Lengkapi fungsi/periode dan konfirmasi dokumen."],
  CONFIRMATION_REQUIRED: [
    "CONFIRMATION_REQUIRED",
    "Lengkapi fungsi/periode dan konfirmasi dokumen.",
  ],
  ALREADY_PUBLISHED: ["DUPLICATE", "Dokumen sudah dipublikasikan."],
  WARNING_REQUIRED: ["WARNING_REQUIRED", "Verifikasi seluruh peringatan sebelum konfirmasi."],
  STALE_REVISION: ["STALE_REVISION", "Data telah berubah. Buka kembali versi terbaru."],
  RESOURCE_NOT_FOUND: ["NOT_FOUND", "Dokumen tidak ditemukan."],
  INVALID_QUANTITY: ["INVALID_QUANTITY", "Isi dengan angka, misalnya 10 atau 2.5"],
};
function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  if (known) return new ServerError(known[0], known[1], error.status, error.issues);
  const shared = SHARED_UPLOAD_MESSAGES[error.code];
  return shared ? new ServerError(error.code, shared, error.status, error.issues) : error;
}

const documentPath = (id: string) => `/bank/historical-documents/${encodeURIComponent(id)}`;
/** Where the page opens the original XLSX of an OE Historis. */
export const historicalContentPath = (baseUrl: string, id: string) =>
  `${baseUrl.replace(/\/$/, "")}${documentPath(id)}/content`;

/** Details of each OE Historis, kept per revision so a reload asks only for what changed. */
export function createHistoricalCache() {
  const details = new Map<string, ServerHistoricalDetail>();
  return {
    remember(detail: ServerHistoricalDetail) {
      details.set(detail.id, detail);
    },
    async load(client: HttpClient, documents: readonly ServerHistoricalDocument[]) {
      const loaded = await Promise.all(
        documents.map(async (document): Promise<ServerHistoricalDetail> => {
          const known = details.get(document.id);
          if (known?.revision === document.revision) return known;
          // A published OE Historis is not reviewed again: its items are not needed on the page.
          if (document.status === "PUBLISHED") return { ...document, items: [] };
          try {
            return await client.request(documentPath(document.id), { read: readHistoricalDetail });
          } catch (error) {
            // One document that cannot be read now keeps its last reading; Bank Data OE still loads.
            if (known) return known;
            throw error;
          }
        }),
      );
      details.clear();
      loaded.forEach((detail) => details.set(detail.id, detail));
      return loaded;
    },
  };
}
type HistoricalCache = ReturnType<typeof createHistoricalCache>;

/** Puts the server's OE Historis and Bank Data OE counts into the browser store, newest first. */
export function mergeServerBank(
  state: LocalState,
  documents: readonly ServerHistoricalDetail[],
  summary: ServerSummary,
) {
  state.documents = [
    ...documents.map(toHistoricalRecord),
    ...state.documents.filter((d) => d.kind !== "HISTORICAL_OE"),
  ];
  state.bankSummary = { referenceCount: summary.referenceCount, units: [...summary.units] };
}

/**
 * OE Historis and Bantuan Estimasi on the server. The server's reader reads the XLSX, as for an
 * OE Pengadaan, from a stored upload; saving names that upload and the table it chose, and the
 * server owns every status. The page's own checks run first, so a refusal reads as in the mock runtime.
 */
export function createServerHistoricalPrices(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  cache: HistoricalCache,
  local: HistoricalPricesGateway,
): HistoricalPricesGateway {
  const unitPriceAids = createUnitPriceAids(client, store);
  const sender = createStoredFileSender(client);
  const read = serverReader(client, "OE", OE_PREPARATION, sender);
  /** Writes the document the server answered with, when a reload has not brought it in yet. */
  function keep(detail: ServerHistoricalDetail) {
    cache.remember(detail);
    store.transaction(() => {
      const record = toHistoricalRecord(detail);
      const index = store.state.documents.findIndex((d) => d.id === detail.id);
      if (index >= 0 && store.state.documents[index].revision >= detail.revision) return;
      if (index >= 0) store.state.documents[index] = record;
      else store.state.documents.unshift(record);
      store.emit();
    });
    return toDocument(copy(store.state.documents.find((d) => d.id === detail.id)!));
  }
  const ask = (path: string, method: "POST" | "PUT", body: unknown) =>
    client.request(path, { method, body, read: readHistoricalDetail });
  async function command(send: () => Promise<ServerHistoricalDetail>) {
    try {
      const detail = await send();
      // Known before the reload, so the reload does not ask for the same document again.
      cache.remember(detail);
      await reload().catch(() => undefined);
      return keep(detail);
    } catch (error) {
      if (error instanceof ServerError && error.code === "STALE_REVISION")
        await reload().catch(() => undefined);
      throw explained(error);
    }
  }
  const historical = (id: string) => {
    const document = store.doc(id);
    if (document.kind !== "HISTORICAL_OE")
      throw new DomainError("WRONG_KIND", "Pilih dokumen historis.");
    return document;
  };
  return {
    ...local,
    unitPriceAids,
    historicalMaxBytes: SPREADSHEET_MAX_BYTES,
    async uploadHistorical(file: BinarySource, progress: (label: string) => void) {
      const name = file.name.toLowerCase();
      if (
        !WORKBOOK_EXTENSIONS.some((extension) => name.endsWith(extension)) ||
        file.size <= 0 ||
        file.size > SPREADSHEET_MAX_BYTES
      )
        throw new DomainError("INVALID_FILE", INVALID_FILE.OE);
      progress("Memeriksa berkas");
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size)
        throw new DomainError("INVALID_FILE", OE_PREPARATION.sizeMismatch);
      progress(READING_PROGRESS);
      // A file not read this time is refused SPREADSHEET_NOT_READ: the page offers Coba lagi.
      const reading = await read(bytes, file);
      const sheet = chosenSheet(reading);
      // The stored upload the reader read is named again; the server takes the table it chose.
      return command(() =>
        sender.withStoredFile(
          { bytes, filename: file.name, kind: "SPREADSHEET" },
          (stored) =>
            ask("/bank/historical-documents", "POST", {
              filename: file.name,
              stored_file: stored,
              sheet_id: sheet.id,
            }),
          { known: reading.upload },
        ),
      );
    },
    async setHistoricalMetadata(id, input, expectedRevision) {
      historical(id);
      const functionName = requireFungsi(input.functionName);
      if (!/^\d{4}$/.test(input.period))
        throw new DomainError("INVALID_PERIOD", "Periode harus berupa tahun empat digit.");
      return command(() =>
        ask(`${documentPath(id)}/metadata`, "PUT", {
          expected_revision: expectedRevision,
          function_name: functionName,
          period: input.period,
        }),
      );
    },
    async confirmHistorical(id, expectedRevision, acknowledged) {
      historical(id);
      return command(() =>
        ask(`${documentPath(id)}/confirmation`, "POST", {
          expected_revision: expectedRevision,
          acknowledged,
        }),
      );
    },
    async publishHistory(id, expectedRevision) {
      assertPublishable(historical(id));
      return command(() =>
        ask(`${documentPath(id)}/publication`, "POST", { expected_revision: expectedRevision }),
      );
    },
    async estimate(input) {
      requireText(input.description, "Uraian pekerjaan");
      const found = await client
        .request("/bank/estimate", {
          method: "POST",
          body: {
            description: input.description,
            unit: input.unit,
            quantity: input.quantity,
            use_similar: input.useSimilar ?? false,
          },
          read: readEstimate,
        })
        .catch((error: unknown) => {
          throw explained(error);
        });
      const similar = {
        similarCandidates: found.similarCandidates,
        similarUnavailable: found.similarUnavailable,
      };
      if (!found.price) {
        if (!found.similarCandidates.length && !found.similarUnavailable)
          throw new DomainError("INSUFFICIENT_DATA", "Tidak ada acuan harga yang cocok.");
        return similar;
      }
      const estimate: Estimate = {
        id: store.id("estimate"),
        description: input.description,
        unit: input.unit,
        quantity: input.quantity,
        referenceIds: found.references.map((r) => r.id),
        ...(found.similarIds.length ? { similarIds: found.similarIds } : {}),
        ...found.price,
        createdAt: new Date().toISOString(),
      };
      // Nothing is saved on the server: the result and its references stay with this page.
      store.transaction(() => {
        const ids = new Set(estimate.referenceIds);
        store.state.historicalItems = [
          ...store.state.historicalItems.filter((item) => !ids.has(item.id)),
          ...found.references,
        ];
        store.state.estimates.unshift(estimate);
        store.emit();
      });
      return { estimate: copy(estimate), ...similar };
    },
  };
}

/** A Draft OE Historis taken from a Drive folder, read from the server when a reload missed it. */
async function historicalDraft(
  client: HttpClient,
  store: LocalStore,
  cache: HistoricalCache,
  id: string,
) {
  if (!store.state.documents.some((d) => d.id === id)) {
    const detail = await client.request(documentPath(id), { read: readHistoricalDetail });
    cache.remember(detail);
    store.transaction(() => {
      if (!store.state.documents.some((d) => d.id === id))
        store.state.documents.unshift(toHistoricalRecord(detail));
      store.emit();
    });
  }
  return toDocument(copy(store.state.documents.find((d) => d.id === id)!));
}

/** OE Historis, Referensi Historis and Bantuan Estimasi live on the server; OE Workspace stays. */
export function bankServerModule(
  baseUrl = "/api",
  drive: Pick<Parameters<typeof createServerHistoricalDrive>[0], "pollInterval" | "fetchFile"> = {},
): ServerModule {
  const cache = createHistoricalCache();
  return {
    async load(client) {
      const [documents, summary] = await Promise.all([
        client.request("/bank/historical-documents", {
          read: (value) => list(object(value).items).map(readHistoricalDocument),
        }),
        client.request("/bank/summary", { read: readSummary }),
      ]);
      const details = await cache.load(client, documents);
      return (state) => mergeServerBank(state, details, summary);
    },
    connect(services, { client, store, reload }) {
      const sources = (): DocumentSource[] =>
        store.state.documents
          .filter((d) => d.kind === "HISTORICAL_OE" && d.fixtureId === d.id)
          .map((d) => ({
            id: d.id,
            name: d.name,
            path: historicalContentPath(baseUrl, d.id),
            kind: "HISTORICAL_OE" as const,
          }));
      return {
        ...services,
        processing: {
          ...services.processing,
          availableSources: () => [...services.processing.availableSources(), ...sources()],
        },
        historicalPricesGateway: createServerHistoricalPrices(
          client,
          store,
          reload,
          cache,
          services.historicalPricesGateway,
        ),
        // Drive folder of OE Historis: see bank-drive.ts.
        historicalDrive: createServerHistoricalDrive({
          client,
          reload,
          draft: (id) => historicalDraft(client, store, cache, id),
          ...drive,
        }),
      };
    },
  };
}
