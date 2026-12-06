import type { HistoricalPricesGateway } from "../../modules/historical-prices/application/ports";
import {
  checkedTree,
  type OeNode,
  type OeStatus,
  type OeWorkspaceDraft,
} from "../../modules/historical-prices/domain/oe-workspace";
import { DomainError } from "../../shared/kernel/validation";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import { openableWorkspace } from "../local/historical/oe-workspace";
import type { LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import type { ServerModule } from "./server-module";
import { SHARED_UPLOAD_MESSAGES } from "./spreadsheets";
import { createStoredFileSender, type StoredFileSender } from "./stored-files";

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
function count(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
    throw new Error("Invalid revision");
  return value;
}
const absent = (value: unknown) => value === null || value === undefined;
/** A typed or finished harga satuan: Material and Jasa as decimal text, either may be empty. */
function price(value: unknown) {
  const raw = object(value);
  if (typeof raw.material !== "string" || typeof raw.service !== "string")
    throw new Error("Invalid price");
  return { material: raw.material, service: raw.service };
}

const OE_STATUSES = ["none", "draft", "done", "uploaded"] as const;
function oeStatus(value: unknown): OeStatus {
  if (!OE_STATUSES.includes(value as OeStatus)) throw new Error("Invalid OE status");
  return value as OeStatus;
}

/** Pakai acuan mirip of an Item; false or left out, as by a server without it, is not used. */
function similarAccepted(value: unknown) {
  if (absent(value)) return false;
  if (typeof value !== "boolean") throw new Error("Invalid flag");
  return value;
}

function readNode(value: unknown): OeNode {
  const raw = object(value);
  if (raw.kind !== "group" && raw.kind !== "item") throw new Error("Invalid kind");
  if (typeof raw.description !== "string") throw new Error("Invalid description");
  return {
    id: text(raw.id, 200),
    kind: raw.kind,
    description: raw.description,
    ...(absent(raw.quantity) ? {} : { quantity: text(raw.quantity, 64) }),
    ...(absent(raw.unit) ? {} : { unit: text(raw.unit, 100) }),
    ...(absent(raw.typed) ? {} : { typed: price(raw.typed) }),
    ...(similarAccepted(raw.similar_accepted) ? { useSimilar: true as const } : {}),
    children: list(raw.children ?? []).map(readNode),
  };
}

/**
 * A tree as the server keeps it: Pakai acuan mirip goes as `similar_accepted`, only on an Item
 * that uses it, so a server that does not know it yet still keeps every other tree.
 */
function serverTree(tree: readonly OeNode[]): unknown[] {
  return tree.map(({ useSimilar, children, ...node }) => ({
    ...node,
    ...(useSimilar ? { similar_accepted: true } : {}),
    children: serverTree(children),
  }));
}

/** `GET`, `PUT` and `POST …/completion` of `/bank/workspaces/{procurement_id}`. */
export interface ServerWorkspace {
  procurementId: string;
  oeStatus: OeStatus;
  draft?: OeWorkspaceDraft;
}
export function readWorkspace(value: unknown): ServerWorkspace {
  const raw = object(value);
  const procurementId = text(raw.procurement_id, 64);
  const status = oeStatus(raw.oe_status);
  if (absent(raw.draft)) return { procurementId, oeStatus: status };
  const draft = object(raw.draft);
  if (draft.status !== "DRAFT" && draft.status !== "DONE") throw new Error("Invalid Draft status");
  const done = draft.status === "DONE";
  return {
    procurementId,
    oeStatus: status,
    draft: {
      procurementId,
      status: done ? "done" : "draft",
      tree: list(draft.tree).map(readNode),
      savedAt: time(draft.updated_at),
      revision: count(draft.revision),
      ...(done
        ? {
            documentId: text(draft.document_id, 64),
            prices: Object.fromEntries(
              Object.entries(object(draft.prices)).map(([id, p]) => [id, price(p)]),
            ),
          }
        : {}),
    },
  };
}

/** The OE status of every Pengadaan, as the server's list of Pengadaan carries it. */
function readOeStatuses(value: unknown) {
  return list(object(value).items).map((item) => {
    const raw = object(item);
    return { procurementId: text(raw.id, 64), oeStatus: oeStatus(raw.oe_status) };
  });
}

/** The page's own words, as in the mock runtime, for what the server refused. */
const UNRESOLVED = "Nilai belum tersedia. Isi angka atau tandai kosong setelah memeriksa sumber.";
const MESSAGES: Record<string, [code: string, message: string]> = {
  STALE_REVISION: ["STALE_REVISION", "Data telah berubah. Buka kembali versi terbaru."],
  OE_UPLOADED: ["OE_UPLOADED", "OE Pengadaan ini sudah diunggah."],
  OE_DONE: ["OE_DONE", "OE ini sudah selesai."],
  OE_UNPRICED: ["OE_UNPRICED", "Semua Item Pekerjaan harus punya harga."],
  RESOURCE_NOT_FOUND: ["NOT_FOUND", "Draft OE tidak ditemukan."],
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  INVALID_VALUE: ["INVALID_VALUE", "Nilai harus berupa angka desimal non-negatif."],
  WARNING_REQUIRED: ["WARNING_REQUIRED", "Periksa peringatan sumber sebelum konfirmasi OE."],
  OE_UNRESOLVED: ["OE_UNRESOLVED", UNRESOLVED],
  DOCUMENT_TOO_LARGE: ["INVALID_FILE", OE_PREPARATION.invalidFile],
  EMPTY_DOCUMENT: ["INVALID_FILE", OE_PREPARATION.invalidFile],
  UNSUPPORTED_DOCUMENT: ["INVALID_FILE", OE_PREPARATION.invalidFile],
};
function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  if (known) return new ServerError(known[0], known[1], error.status, error.issues);
  const shared = SHARED_UPLOAD_MESSAGES[error.code];
  return shared ? new ServerError(error.code, shared, error.status, error.issues) : error;
}
/** Refusals that mean the Draft changed elsewhere; the reload shows what it is now. */
const CHANGED = ["STALE_REVISION", "OE_UPLOADED", "OE_DONE", "RESOURCE_NOT_FOUND"];

const workspacePath = (procurementId: string) =>
  `/bank/workspaces/${encodeURIComponent(procurementId)}`;

/** Puts the Drafts the server answered with into the browser store, in place of every other. */
export function mergeServerWorkspaces(state: LocalState, workspaces: readonly ServerWorkspace[]) {
  state.workspaceDrafts = workspaces.flatMap((w) => (w.draft ? [w.draft] : []));
}

/**
 * Draft OE Workspace on the server, one per Pengadaan, saved with its revision so a save from
 * another Akun in between is refused. The page's own checks run first, so a refusal reads as in
 * the mock runtime. Selesaikan OE is one server command that keeps the tree, puts the written XLSX
 * in as the confirmed OE Pengadaan and makes the Draft Selesai, or changes nothing.
 */
export function createServerOeWorkspace(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  sender: StoredFileSender = createStoredFileSender(client),
): Pick<
  HistoricalPricesGateway,
  "saveWorkspaceDraft" | "discardWorkspaceDraft" | "finishWorkspaceDraft" | "completeWorkspaceDraft"
> {
  /** The revision the page knows of the Pengadaan's Draft; none while the OE is Belum ada. */
  const revision = (procurementId: string, status: OeStatus) =>
    status === "draft"
      ? (store.state.workspaceDrafts.find((d) => d.procurementId === procurementId)?.revision ??
        null)
      : null;
  /** Writes the server's answer when the reload after the command does not bring it in. */
  function keep(answer: ServerWorkspace) {
    store.transaction(() => {
      store.state.workspaceDrafts = [
        ...(answer.draft ? [answer.draft] : []),
        ...store.state.workspaceDrafts.filter((d) => d.procurementId !== answer.procurementId),
      ];
      store.emit();
    });
  }
  async function command(send: () => Promise<ServerWorkspace>) {
    try {
      const answer = await send();
      await reload().catch(() => keep(answer));
      return answer.oeStatus;
    } catch (error) {
      if (error instanceof ServerError && CHANGED.includes(error.code))
        await reload().catch(() => undefined);
      throw explained(error);
    }
  }
  return {
    async saveWorkspaceDraft(procurementId, tree) {
      const status = openableWorkspace(store, procurementId);
      const kept = checkedTree(tree);
      if (status === "none" && !kept.length) return "none";
      return command(() =>
        client.request(workspacePath(procurementId), {
          method: "PUT",
          body: { expected_revision: revision(procurementId, status), tree: serverTree(kept) },
          read: readWorkspace,
        }),
      );
    },
    async discardWorkspaceDraft(procurementId) {
      const status = openableWorkspace(store, procurementId);
      const known = revision(procurementId, status);
      if (known === null) return;
      await command(() =>
        client.request(`${workspacePath(procurementId)}?expected_revision=${known}`, {
          method: "DELETE",
          read: (value) => readWorkspace({ procurement_id: procurementId, ...object(value) }),
        }),
      );
    },
    finishWorkspaceDraft() {
      // The server makes the Draft Selesai in the same command that puts the OE in.
      return Promise.reject(new DomainError("NOT_SUPPORTED", "Selesaikan OE lewat server."));
    },
    async completeWorkspaceDraft({ procurementId, oe, fileName, bytes, sheet }) {
      const status = openableWorkspace(store, procurementId);
      // The XLSX PRISM wrote goes in parts as a stored upload; its table, read in the browser,
      // goes with the command.
      return command(() =>
        sender.withStoredFile(
          {
            bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
            filename: fileName,
            kind: "SPREADSHEET",
          },
          (stored) =>
            client.request(`${workspacePath(procurementId)}/completion`, {
              method: "POST",
              body: {
                expected_revision: revision(procurementId, status),
                tree: serverTree(oe.tree),
                prices: oe.prices,
                filename: fileName,
                stored_file: stored,
                sheet,
              },
              read: readWorkspace,
            }),
        ),
      );
    },
  };
}

/**
 * Draft OE Workspace on the server. Every Pengadaan carries its OE status; the Draft of each one
 * with a Draft or a Selesai OE is read. Comes after the Bank Data OE module, whose gateway it
 * completes.
 */
export const oeWorkspaceServerModule: ServerModule = {
  async load(client) {
    const statuses = await client.request("/procurements", { read: readOeStatuses });
    const workspaces = await Promise.all(
      statuses
        .filter((s) => s.oeStatus === "draft" || s.oeStatus === "done")
        .map((s) => client.request(workspacePath(s.procurementId), { read: readWorkspace })),
    );
    return (state) => mergeServerWorkspaces(state, workspaces);
  },
  connect: (services, { client, store, reload }) => ({
    ...services,
    historicalPricesGateway: {
      ...services.historicalPricesGateway,
      ...createServerOeWorkspace(client, store, reload),
    },
  }),
};
