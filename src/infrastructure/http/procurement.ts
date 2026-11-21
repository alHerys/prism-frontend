import type { ProcurementGateway } from "../../modules/procurement/application/ports";
import {
  PROCUREMENT_CATEGORIES,
  type Procurement,
  type Vendor,
} from "../../modules/procurement/domain/models";
import { validateProcurement, validateVendor } from "../../modules/procurement/domain/validation";
import type { Activity, Module } from "../../modules/evaluations/domain/models";
import { DomainError } from "../../shared/kernel/validation";
import { refreshHEA } from "../local/evaluations/hea";
import type { LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import type { ServerModule } from "./server-module";

const MODULES: readonly Module[] = ["PROCUREMENT", "HEA", "PRICE_DEVIATION", "BANK"];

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
function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  if (!values.includes(value as T)) throw new Error("Invalid value");
  return value as T;
}
function time(value: unknown) {
  const at = text(value, 64);
  if (Number.isNaN(Date.parse(at))) throw new Error("Invalid time");
  return at;
}
const optionalId = (value: unknown) =>
  value === null || value === undefined ? undefined : text(value, 64);

/** A Pengadaan as the server sends it; preferences stay in the browser until they move to the server. */
export interface ServerProcurement {
  procurement: Omit<Procurement, "preferences" | "preferenceRevision" | "preferenceConfirmed">;
  vendors: Vendor[];
}

function readVendor(value: unknown): Vendor {
  const raw = object(value);
  return {
    id: text(raw.id, 64),
    procurementId: text(raw.procurement_id, 64),
    name: text(raw.name, 300),
    createdAt: time(raw.created_at),
  };
}

export function readProcurement(value: unknown): ServerProcurement {
  const raw = object(value);
  const procurement = {
    id: text(raw.id, 64),
    name: text(raw.name, 300),
    number: text(raw.number, 100),
    functionName: text(raw.function_name, 200),
    category: oneOf(PROCUREMENT_CATEGORIES, raw.category),
    createdAt: time(raw.created_at),
  };
  const vendors = list(raw.vendors).map(readVendor);
  if (vendors.some((v) => v.procurementId !== procurement.id))
    throw new Error("Vendor of another Pengadaan");
  return { procurement, vendors };
}

export function readActivity(value: unknown): Activity {
  const raw = object(value);
  const actor = object(raw.actor);
  const procurementId = optionalId(raw.procurement_id);
  const snapshotId = optionalId(raw.snapshot_id);
  return {
    id: text(raw.id, 64),
    createdAt: time(raw.created_at),
    ...(procurementId ? { procurementId } : {}),
    module: oneOf(MODULES, raw.module),
    type: text(raw.type, 64),
    summary: text(raw.summary),
    ...(snapshotId ? { snapshotId } : {}),
    actor: { accountId: text(actor.account_id, 64), name: text(actor.name, 200) },
  };
}

const items =
  <T>(read: (value: unknown) => T) =>
  (value: unknown) =>
    list(object(value).items).map(read);

/** The page's own words for what the server refused; other refusals keep the server's. */
const MESSAGES: Record<string, [code: string, message: string]> = {
  DUPLICATE_NUMBER: ["DUPLICATE", "Nomor pengadaan sudah digunakan."],
  DUPLICATE_VENDOR: ["DUPLICATE", "Vendor sudah terdaftar."],
  FUNGSI_UNKNOWN: ["REQUIRED", "Pilih Fungsi."],
  CATEGORY_REQUIRED: ["REQUIRED", "Pilih Barang, Jasa, atau keduanya."],
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  STALE_REVISION: ["STALE_REVISION", "Data telah berubah. Buka kembali versi terbaru."],
};
const FIELD_LABELS: Record<string, string> = {
  name: "Nama pengadaan",
  number: "Nomor pengadaan",
};

function explained(error: unknown, vendor = false): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  if (known) return new ServerError(known[0], known[1], error.status, error.issues);
  if (error.code === "FIELD_REQUIRED") {
    const field = error.issues[0]?.field ?? "name";
    const label = vendor ? "Nama vendor" : (FIELD_LABELS[field] ?? "Data");
    return new ServerError("REQUIRED", `${label} wajib diisi.`, error.status, error.issues);
  }
  return error;
}

/**
 * Pengadaan and Vendor saved on the server. The page's own checks run first, so a refusal reads
 * the same as in the mock runtime; the server checks again and owns the result.
 */
export function createServerProcurementGateway(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
): ProcurementGateway {
  const settle = async () => {
    // A reload that fails leaves the saved command standing; the next one catches up.
    await reload().catch(() => undefined);
  };
  return {
    async createProcurement(input) {
      const valid = validateProcurement(
        input,
        store.state.procurements.map((p) => p.number),
      );
      const created = await client
        .request("/procurements", {
          method: "POST",
          body: {
            name: valid.name,
            number: valid.number,
            function_name: valid.functionName,
            category: valid.category,
          },
          read: readProcurement,
        })
        .catch((error: unknown) => {
          throw explained(error);
        });
      const procurement = {
        ...created.procurement,
        preferenceRevision: 0,
        preferenceConfirmed: false,
      };
      await settle();
      // Without a reload the page still opens what was saved, until the next reload replaces it.
      if (!store.state.procurements.some((p) => p.id === procurement.id))
        store.transaction(() => {
          store.state.procurements.unshift({ ...procurement });
          store.emit();
        });
      return procurement;
    },
    async addVendor(procurementId, name) {
      store.proc(procurementId);
      validateVendor(
        name,
        store.state.vendors.filter((v) => v.procurementId === procurementId).map((v) => v.name),
      );
      const vendor = await client
        .request(`/procurements/${encodeURIComponent(procurementId)}/vendors`, {
          method: "POST",
          body: { name: name.trim() },
          read: readVendor,
        })
        .catch((error: unknown) => {
          throw explained(error, true);
        });
      await settle();
      // As in the mock runtime, a new Vendor brings the HEA of confirmed preferences up to date.
      try {
        store.transaction(() => {
          if (!store.state.vendors.some((v) => v.id === vendor.id))
            store.state.vendors.push({ ...vendor });
          refreshHEA(store, procurementId);
          store.emit();
        });
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
      }
      return vendor;
    },
  };
}

const byNewest = (a: { createdAt: string }, b: { createdAt: string }) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt);

/**
 * Puts the server's Pengadaan, Vendor and Aktivitas into the browser store. Records other modules
 * still keep in the browser survive: preferences of a Pengadaan, a Vendor added with its Form A5,
 * and the Aktivitas those modules write. They last until the tab is reloaded.
 */
export function mergeServerProcurements(
  state: LocalState,
  procurements: readonly ServerProcurement[],
  activities: readonly Activity[],
) {
  const previous = new Map(state.procurements.map((p) => [p.id, p]));
  const ids = new Set(procurements.map((p) => p.procurement.id));
  const serverVendors = procurements.flatMap((p) => p.vendors);
  const vendorIds = new Set(serverVendors.map((v) => v.id));
  const eventIds = new Set(activities.map((a) => a.id));
  state.procurements = procurements.map(({ procurement }) => {
    const local = previous.get(procurement.id);
    return {
      ...procurement,
      ...(local?.preferences ? { preferences: local.preferences } : {}),
      preferenceRevision: local?.preferenceRevision ?? 0,
      preferenceConfirmed: local?.preferenceConfirmed ?? false,
    };
  });
  state.vendors = [
    ...serverVendors,
    ...state.vendors.filter((v) => !vendorIds.has(v.id) && ids.has(v.procurementId)),
  ];
  state.events = [...activities, ...state.events.filter((e) => !eventIds.has(e.id))].sort(byNewest);
}

/** Pengadaan, Vendor and Aktivitas live on the server; every other module stays in the browser. */
export const procurementServerModule: ServerModule = {
  async load(client) {
    const [procurements, activities] = await Promise.all([
      client.request("/procurements", { read: items(readProcurement) }),
      client.request("/activities", { read: items(readActivity) }),
    ]);
    return (state) => mergeServerProcurements(state, procurements, activities);
  },
  connect: (services, { client, store, reload }) => ({
    ...services,
    procurementGateway: createServerProcurementGateway(client, store, reload),
  }),
};
