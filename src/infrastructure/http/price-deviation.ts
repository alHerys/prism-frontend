import type { EvaluationsGateway } from "../../modules/evaluations/application/ports";
import type {
  PriceAmounts,
  PriceSummary,
  ResultRow,
  Snapshot,
} from "../../modules/evaluations/domain/models";
import type { LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import type { ServerModule } from "./server-module";

const evaluationsPath = (procurementId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}/price-deviation/evaluations`;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
}
function text(value: unknown, max = 20_000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
const optionalText = (value: unknown, max = 20_000) =>
  value === undefined || value === null || value === "" ? undefined : text(value, max);
function time(value: unknown) {
  const at = text(value, 64);
  if (Number.isNaN(Date.parse(at))) throw new Error("Invalid time");
  return at;
}
/** Exact decimal text as the server calculated it; a deviation may be negative. */
function decimal(value: unknown, signed = false) {
  if (
    typeof value !== "string" ||
    value.length > 200 ||
    !(signed ? /^-?\d+(\.\d+)?$/ : /^\d+(\.\d+)?$/).test(value)
  )
    throw new Error("Invalid decimal");
  return value;
}
const category = (value: unknown) => {
  if (value !== "MATERIAL" && value !== "SERVICE") throw new Error("Invalid category");
  return value;
};

function readRow(value: unknown): ResultRow {
  const raw = object(value);
  const number = optionalText(raw.number, 100);
  const level = raw.level;
  if (level !== undefined && (!Number.isInteger(level) || Number(level) < 0))
    throw new Error("Invalid level");
  const placement = {
    ...(number === undefined ? {} : { number }),
    ...(level === undefined ? {} : { level: Number(level) }),
  };
  if (raw.group === true) return { description: text(raw.description), group: true, ...placement };
  const classification = raw.classification;
  if (classification !== "TIMPANG" && classification !== "TIDAK_TIMPANG")
    throw new Error("Invalid classification");
  return {
    description: text(raw.description),
    category: category(raw.category),
    unit: typeof raw.unit === "string" ? raw.unit : "",
    ...(raw.volume === undefined ? {} : { volume: decimal(raw.volume) }),
    oe: decimal(raw.oe),
    offer: decimal(raw.offer),
    source: text(raw.source),
    percentageAgainstOE: decimal(raw.percentageAgainstOE),
    deviation: decimal(raw.deviation, true),
    classification,
    ...placement,
    ...(raw.oeTotal === undefined
      ? {}
      : { oeTotal: decimal(raw.oeTotal), offerTotal: decimal(raw.offerTotal) }),
  };
}

function readAmounts(value: unknown): PriceAmounts {
  const raw = object(value);
  const side = (v: unknown) => {
    const sums = object(v);
    return { MATERIAL: decimal(sums.MATERIAL), SERVICE: decimal(sums.SERVICE) };
  };
  return { oe: side(raw.oe), offer: side(raw.offer) };
}

function readSummary(value: unknown): PriceSummary {
  const raw = object(value);
  const combined = object(raw.combined);
  return {
    sections: Object.fromEntries(
      Object.entries(object(raw.sections)).map(([number, sums]) => [number, readAmounts(sums)]),
    ),
    totals: readAmounts(raw.totals),
    combined: { oe: decimal(combined.oe), offer: decimal(combined.offer) },
  };
}

const REASONS: Record<string, string> = {
  ONLY_IN_OE: "tidak ada di Rincian Penawaran",
  ONLY_IN_OFFER: "tidak ada di OE",
  MULTIPLE_CANDIDATES: "pasangan tidak tunggal",
  UNIT_DIFFERS: "satuan berbeda",
  VOLUME_DIFFERS: "volume berbeda",
  OE_PRICE_MISSING: "harga OE kosong",
  OE_PRICE_ZERO: "harga OE nol",
  OFFER_PRICE_MISSING: "harga penawaran kosong",
};

/** One line the server could not compare, in the words the page shows. */
function unevaluatedText(value: unknown) {
  const raw = object(value);
  const reason = REASONS[text(raw.reason, 40)];
  if (!reason) throw new Error("Invalid reason");
  const part =
    raw.category === "MATERIAL" ? "Material, " : raw.category === "SERVICE" ? "Jasa, " : "";
  const number = optionalText(raw.number, 100);
  return `${number ? `${number} ` : ""}${text(raw.description)} (${part}${reason})`;
}

function source(value: unknown, kind: "OE" | "OFFER", procurementId: string, vendorId?: string) {
  const raw = object(value);
  const sha256 = text(raw.sha256, 64);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid hash");
  return {
    id: text(raw.document_id, 64),
    name: text(raw.original_filename, 255),
    procurementId,
    kind,
    ...(vendorId ? { vendorId } : {}),
    sha256,
    revision: Number(raw.revision),
  };
}

/**
 * A Hasil Evaluasi Harga Timpang as the pages read a result: the rows and totals the server
 * calculated, and `inputs` naming the OE and Rincian Penawaran it was calculated from.
 */
export function readPriceEvaluation(value: unknown): Snapshot {
  const raw = object(value);
  const procurementId = text(raw.procurement_id, 64);
  const vendorId = text(raw.vendor_id, 64);
  if (raw.status !== "COMPLETE" && raw.status !== "PARTIAL") throw new Error("Invalid status");
  const frozen = object(raw.snapshot);
  const by = object(raw.created_by);
  return {
    id: text(raw.id, 64),
    procurementId,
    module: "PRICE_DEVIATION",
    vendorId,
    vendorName: text(raw.vendor_name, 300),
    createdAt: time(raw.created_at),
    status: raw.status,
    rows: list(frozen.rows).map(readRow),
    summary: readSummary(frozen.summary),
    excluded: list(frozen.unevaluated).map(unevaluatedText),
    inputs: {
      oe: source(frozen.oe, "OE", procurementId),
      offer: source(frozen.offer, "OFFER", procurementId, vendorId),
    },
    policy: text(frozen.policy, 1000),
    actor: { accountId: text(by.account_id, 64), name: text(by.name, 200) },
  };
}

/** Puts the server's Harga Timpang results into the browser store, newest first. */
export function mergeServerPriceDeviation(state: LocalState, evaluations: readonly Snapshot[]) {
  state.snapshots = [
    ...evaluations,
    ...state.snapshots.filter((s) => s.module !== "PRICE_DEVIATION"),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

const EXPLAINED: Record<string, [code: string, message: string]> = {
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  EVALUATION_NOT_FOUND: ["NOT_FOUND", "Hasil tidak ditemukan."],
};
function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = EXPLAINED[error.code];
  return known ? new ServerError(known[0], known[1], error.status, error.issues) : error;
}

/** A report made from a server Harga Timpang result is noted on the server. */
export function createServerPriceExportGateway(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  base: EvaluationsGateway,
): EvaluationsGateway {
  return {
    async recordExport(snapshotId, kind) {
      const snapshot = store.state.snapshots.find((s) => s.id === snapshotId);
      if (snapshot?.module !== "PRICE_DEVIATION") return base.recordExport(snapshotId, kind);
      await client
        .request(
          `${evaluationsPath(snapshot.procurementId)}/${encodeURIComponent(snapshotId)}/exports`,
          { method: "POST", read: () => undefined },
        )
        .catch((error: unknown) => {
          throw explained(error);
        });
      await reload().catch(() => undefined);
    },
  };
}

/**
 * Hasil Evaluasi Harga Timpang live on the server, which calculates them when an OE or Rincian
 * Penawaran is confirmed. The page reads them after every reload.
 */
export const priceDeviationServerModule: ServerModule = {
  async load(client) {
    const evaluations = await client.request("/price-deviation/evaluations", {
      read: (value) => list(object(value).items).map(readPriceEvaluation),
    });
    return (state) => mergeServerPriceDeviation(state, evaluations);
  },
  connect: (services, { client, store, reload }) => ({
    ...services,
    evaluationsGateway: createServerPriceExportGateway(
      client,
      store,
      reload,
      services.evaluationsGateway,
    ),
  }),
};
