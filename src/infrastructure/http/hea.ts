import type { HEAGateway } from "../../modules/hea/application/ports";
import type { Preferences } from "../../modules/hea/domain/models";
import { confirmedPreferences, reviewedPreferences } from "../../modules/hea/domain/preferences";
import type { EvaluationsGateway } from "../../modules/evaluations/application/ports";
import type { HEACalculation, ResultRow, Snapshot } from "../../modules/evaluations/domain/models";
import { ensureCurrentDocument } from "../../modules/documents/domain/replacement";
import { pct } from "../../shared/formatting/display";
import { DomainError, copy } from "../../shared/kernel/validation";
import type { LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import { readReview } from "./documents";
import type { ServerModule } from "./server-module";

const procurementPath = (procurementId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}/hea`;

/** Asks the server to calculate HEA from these Form A5, at the revisions the page holds. */
function calculateOnServer<T>(
  client: HttpClient,
  store: LocalStore,
  procurementId: string,
  documentIds: readonly string[],
  read: (value: unknown) => T,
) {
  const p = store.proc(procurementId);
  return client.request(`${procurementPath(procurementId)}/evaluations`, {
    method: "POST",
    body: {
      expected_preferences_revision: p.preferenceRevision,
      documents: documentIds.map((id) => ({
        document_id: id,
        expected_revision: store.doc(id).revision,
      })),
    },
    read,
  });
}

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
function revision(value: unknown, min = 0) {
  if (!Number.isInteger(value) || Number(value) < min) throw new Error("Invalid revision");
  return Number(value);
}
/** Full-precision decimal text, as `roundedMoney` and the reports read it. */
function decimal(value: unknown) {
  if (typeof value !== "string" || value.length > 200 || !/^\d+(\.\d+)?$/.test(value))
    throw new Error("Invalid decimal");
  return value;
}
const ratio = (value: unknown) => {
  const read = decimal(value);
  if (Number(read) > 1) throw new Error("Invalid ratio");
  return read;
};
function actor(value: unknown) {
  const raw = object(value);
  return { accountId: text(raw.account_id, 64), name: text(raw.name, 200) };
}

/** The Preferensi of one Pengadaan as the server keeps them; none typed is revision 0. */
export interface ServerPreferences {
  procurementId: string;
  revision: number;
  preferences?: Preferences;
  confirmed: boolean;
}

export function readPreferences(value: unknown): ServerPreferences {
  const raw = object(value);
  const typed = raw.preferensi_barang !== null && raw.preferensi_barang !== undefined;
  if (typeof raw.confirmed !== "boolean") throw new Error("Invalid confirmation");
  return {
    procurementId: text(raw.procurement_id, 64),
    revision: revision(raw.revision),
    ...(typed
      ? {
          preferences: {
            preferensi_barang: ratio(raw.preferensi_barang),
            preferensi_jasa: ratio(raw.preferensi_jasa),
          },
        }
      : {}),
    confirmed: raw.confirmed,
  };
}

function readCalculation(raw: Record<string, unknown>): HEACalculation {
  const combined = raw.tkdn_gabungan;
  return {
    total: decimal(raw.total),
    ...(combined === null || combined === undefined ? {} : { tkdnCombined: decimal(combined) }),
    kpb: decimal(raw.kp_barang),
    kpj: decimal(raw.kp_jasa),
    heGoods: decimal(raw.he_barang),
    heServices: decimal(raw.he_jasa),
    heCombined: decimal(raw.he_gabungan),
  };
}

const policyText = (policy: Record<string, unknown>) =>
  `Kebijakan evaluasi ${text(policy.status, 40)}; TKDN barang ≥ ${pct(ratio(policy.min_tkdn_barang))}, jasa ≥ ${pct(ratio(policy.min_tkdn_jasa))}; preferensi dikonfirmasi evaluator.`;

/**
 * A Hasil Evaluasi HEA as the pages read a result: the ranked rows from the server's figures, and
 * `inputs` with the Pengadaan, Preferensi and reviewed Form A5 frozen when it was calculated, in
 * the shape the Leaderboard, reports and What-if read.
 */
export function readEvaluation(value: unknown): Snapshot {
  const raw = object(value);
  const id = text(raw.id, 64);
  const procurementId = text(raw.procurement_id, 64);
  if (raw.status !== "COMPLETE" && raw.status !== "PARTIAL") throw new Error("Invalid status");
  const frozen = object(raw.snapshot);
  const procurement = object(frozen.procurement);
  const preferences = object(frozen.preferences);
  const documents = list(frozen.documents).map((item) => {
    const document = object(item);
    const review = readReview(document.review);
    if (review.status !== "CONFIRMED") throw new Error("Unconfirmed input");
    return {
      id: text(document.document_id, 64),
      procurementId,
      vendorId: text(document.vendor_id, 64),
      kind: "FORM_A5" as const,
      name: text(document.original_filename, 255),
      sha256: text(document.sha256, 64),
      status: review.status,
      revision: review.revision,
      reviewed: review.values,
      warnings: review.warnings.map((w) => w.message),
      acknowledged: true,
    };
  });
  const rows: ResultRow[] = list(raw.results).map((item) => {
    const row = object(item);
    const documentId = text(row.document_id, 64);
    const source = documents.find((d) => d.id === documentId);
    if (!source) throw new Error("Result without its Form A5");
    // Field order as the browser calculator records it.
    return {
      vendorId: text(row.vendor_id, 64),
      vendorName: text(row.vendor_name, 300),
      rank: revision(row.rank, 1),
      hea: decimal(row.hea),
      calculation: readCalculation(row),
      source: source.name,
    };
  });
  return {
    id,
    procurementId,
    module: "HEA",
    createdAt: time(raw.created_at),
    status: raw.status,
    rows,
    excluded: list(frozen.excluded).map((item) => text(object(item).vendor_name, 300)),
    inputs: {
      procurement: {
        id: text(procurement.id, 64),
        name: text(procurement.name, 300),
        number: text(procurement.number, 100),
        preferences: {
          preferensi_barang: ratio(preferences.preferensi_barang),
          preferensi_jasa: ratio(preferences.preferensi_jasa),
        },
        preferenceRevision: revision(preferences.revision, 1),
        preferenceConfirmed: true,
      },
      documents,
    },
    policy: policyText(object(frozen.policy)),
    actor: actor(raw.created_by),
  };
}

const items =
  <T>(read: (value: unknown) => T) =>
  (value: unknown) =>
    list(object(value).items).map(read);

/**
 * Puts the server's Preferensi and Hasil Evaluasi HEA into the browser store. A Pengadaan without
 * Preferensi on the server has none here either. Results of other modules stay in the browser.
 */
export function mergeServerHEA(
  state: LocalState,
  preferences: readonly ServerPreferences[],
  evaluations: readonly Snapshot[],
) {
  const byProcurement = new Map(preferences.map((p) => [p.procurementId, p]));
  state.procurements = state.procurements.map((p) => {
    const saved = byProcurement.get(p.id);
    const rest = { ...p };
    delete rest.preferences;
    return {
      ...rest,
      ...(saved?.preferences ? { preferences: saved.preferences } : {}),
      preferenceRevision: saved?.revision ?? 0,
      preferenceConfirmed: saved?.confirmed ?? false,
    };
  });
  state.snapshots = [...evaluations, ...state.snapshots.filter((s) => s.module !== "HEA")].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

/** The page's own words for what the server refused; other refusals keep the server's. */
const MESSAGES: Record<string, [code: string, message: string]> = {
  STALE_REVISION: ["STALE_REVISION", "Data telah berubah. Buka kembali versi terbaru."],
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  INVALID_VALUE: ["INVALID_VALUE", "Persentase harus berupa rasio 0 hingga 1."],
  PREFERENCES_REQUIRED: ["PREFERENCES_REQUIRED", "Konfirmasi preferensi sebelum evaluasi."],
  DOCUMENTS_REQUIRED: ["REQUIRED", "Pilih dokumen yang akan dievaluasi."],
  DOCUMENT_NOT_FOUND: ["WRONG_SCOPE", "Pilihan dokumen tidak sesuai pengadaan."],
  WRONG_SCOPE: ["WRONG_SCOPE", "Pilihan dokumen tidak sesuai pengadaan."],
  DUPLICATE_VENDOR: ["DUPLICATE", "Pilih satu Form A5 untuk setiap vendor."],
  CONFIRMATION_REQUIRED: ["CONFIRMATION_REQUIRED", "Konfirmasi seluruh dokumen terpilih."],
  DOCUMENT_REMOVED: [
    "DOCUMENT_REMOVED",
    "Dokumen ini telah dihapus. Unggah dokumen baru untuk melanjutkan evaluasi.",
  ],
  DOCUMENT_REPLACED: ["DOCUMENT_REPLACED", "Dokumen ini telah diganti. Buka dokumen terbaru."],
  EVALUATION_NOT_FOUND: ["NOT_FOUND", "Hasil tidak ditemukan."],
};

function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  return known ? new ServerError(known[0], known[1], error.status, error.issues) : error;
}

/**
 * Preferensi and HEA on the server. The page's own checks run first, so a refusal reads the same
 * as in the mock runtime; the server checks again, calculates and owns the result.
 */
export function createServerHEAGateway(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
): HEAGateway {
  const settle = () => reload().catch(() => undefined);
  const send = async <T>(command: () => Promise<T>) => {
    try {
      return await command();
    } catch (error) {
      if (error instanceof ServerError && error.code === "STALE_REVISION") await settle();
      throw explained(error);
    }
  };
  /** The Pengadaan with the server's Preferensi, also when the reload after a command failed. */
  const withPreferences = (saved: ServerPreferences) =>
    store.transaction(() => {
      const p = store.proc(saved.procurementId);
      if (p.preferenceRevision <= saved.revision) {
        if (saved.preferences) p.preferences = saved.preferences;
        p.preferenceRevision = saved.revision;
        p.preferenceConfirmed = saved.confirmed;
        store.emit();
      }
      return copy(p);
    });
  return {
    async setPreferences(procurementId, values, expectedRevision) {
      const p = store.proc(procurementId);
      store.check(p.preferenceRevision, expectedRevision);
      reviewedPreferences(p, values);
      const saved = await send(() =>
        client.request(`${procurementPath(procurementId)}/preferences`, {
          method: "PUT",
          body: {
            expected_revision: expectedRevision,
            preferensi_barang: values.preferensi_barang,
            preferensi_jasa: values.preferensi_jasa,
          },
          read: readPreferences,
        }),
      );
      await settle();
      return withPreferences(saved);
    },
    async confirmPreferences(procurementId, expectedRevision) {
      const p = store.proc(procurementId);
      store.check(p.preferenceRevision, expectedRevision);
      // The page's own check first; the server brings HEA up to date in the same request.
      confirmedPreferences(p);
      const saved = await send(() =>
        client.request(`${procurementPath(procurementId)}/preferences/confirmation`, {
          method: "POST",
          body: { expected_revision: expectedRevision },
          read: readPreferences,
        }),
      );
      await settle();
      return withPreferences(saved);
    },
    async evaluateHEA(procurementId, documentIds) {
      const p = store.proc(procurementId);
      if (!p.preferenceConfirmed || !p.preferences)
        throw new DomainError("PREFERENCES_REQUIRED", "Konfirmasi preferensi sebelum evaluasi.");
      if (!documentIds.length)
        throw new DomainError("REQUIRED", "Pilih dokumen yang akan dievaluasi.");
      const ids = [...new Set(documentIds)];
      ids.map((id) => store.doc(id)).forEach(ensureCurrentDocument);
      const result = await send(() =>
        calculateOnServer(client, store, procurementId, ids, readEvaluation),
      );
      await settle();
      if (!store.state.snapshots.some((s) => s.id === result.id))
        store.transaction(() => {
          store.state.snapshots.unshift(copy(result));
          store.emit();
        });
      return copy(store.state.snapshots.find((s) => s.id === result.id)!);
    },
  };
}

/** A report made from a server result is noted on the server; other results stay in the browser. */
export function createServerEvaluationsGateway(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  base: EvaluationsGateway,
): EvaluationsGateway {
  return {
    async recordExport(snapshotId, kind) {
      const snapshot = store.state.snapshots.find((s) => s.id === snapshotId);
      if (snapshot?.module !== "HEA") return base.recordExport(snapshotId, kind);
      await client
        .request(
          `${procurementPath(snapshot.procurementId)}/evaluations/${encodeURIComponent(snapshotId)}/exports`,
          {
            method: "POST",
            // The Excel report goes without a body, as servers before the Berita Acara expect.
            body: kind === "BERITA_ACARA" ? { kind } : undefined,
            read: () => undefined,
          },
        )
        .catch((error: unknown) => {
          throw explained(error);
        });
      await reload().catch(() => undefined);
    },
  };
}

/**
 * Preferensi and Hasil Evaluasi HEA live on the server, which calculates HEA. What-if still
 * calculates in the browser from the server's latest result; Skenario Tersimpan stay in the browser.
 */
export const heaServerModule: ServerModule = {
  async load(client) {
    const [preferences, evaluations] = await Promise.all([
      client.request("/hea/preferences", { read: items(readPreferences) }),
      client.request("/hea/evaluations", { read: items(readEvaluation) }),
    ]);
    return (state) => mergeServerHEA(state, preferences, evaluations);
  },
  connect: (services, { client, store, reload }) => ({
    ...services,
    heaGateway: createServerHEAGateway(client, store, reload),
    evaluationsGateway: createServerEvaluationsGateway(
      client,
      store,
      reload,
      services.evaluationsGateway,
    ),
  }),
};
