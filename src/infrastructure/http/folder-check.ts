import {
  FOLDER_CHECK_ERRORS,
  FOLDER_FILE_FORMATS,
  FOLDER_FILE_PROBLEMS,
  FOLDER_FILE_ROLES,
  FOLDER_ITEM_BEFORE,
} from "../../modules/documents/domain/folder";
import type {
  FolderCheck,
  FolderCheckError,
  FolderFile,
  FolderFileFormat,
  FolderFileProblem,
  FolderFileRole,
  FolderItem,
  FolderListAnswer,
} from "../../modules/documents/domain/folder";
import type { HistoricalFolderCheck } from "../../modules/historical-prices/domain/historical-folder";
import { readA5Candidate } from "./a5-intelligence";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
}
function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  if (!values.includes(value as T)) throw new Error("Invalid value");
  return value as T;
}
/** Names come from Drive and are shown as text only. */
function text(value: unknown, max = 1000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
/** Only https links are shown as links, so a pasted folder can never run script. */
function httpsUrl(value: unknown) {
  const url = new URL(text(value, 2000));
  if (url.protocol !== "https:") throw new Error("Invalid link");
  return url.href;
}
/** Stored bytes are served by PRISM, never fetched from Google by the browser. */
function sourceUrl(value: unknown) {
  if (value === null) return null;
  const address = text(value, 2000);
  if (address.startsWith("/") && !address.startsWith("//")) return address;
  const url = httpsUrl(address);
  const host = new URL(url).hostname;
  if (
    host === "google.com" ||
    host.endsWith(".google.com") ||
    host.endsWith(".googleusercontent.com")
  )
    throw new Error("Invalid source");
  return url;
}
/** A Form A5 that cannot be read is a failed extraction; the other files stay usable. */
function formA5(value: unknown) {
  if (value === null || value === undefined) return null;
  try {
    return readA5Candidate(value);
  } catch {
    return null;
  }
}

export function readFolderFile(data: unknown): FolderFile {
  const raw = object(data);
  const role = oneOf<FolderFileRole>(FOLDER_FILE_ROLES, raw.role);
  if (
    raw.byte_size !== null &&
    (!Number.isSafeInteger(raw.byte_size) || (raw.byte_size as number) < 0)
  )
    throw new Error("Invalid size");
  if (
    raw.vendor_name !== null &&
    (typeof raw.vendor_name !== "string" || raw.vendor_name.length > 200)
  )
    throw new Error("Invalid vendor");
  if (typeof raw.already_present !== "boolean") throw new Error("Invalid presence");
  const file: FolderFile = {
    id: text(raw.id),
    name: text(raw.name),
    format: oneOf<FolderFileFormat>(FOLDER_FILE_FORMATS, raw.format),
    byteSize: raw.byte_size as number | null,
    version: text(raw.version),
    role,
    vendorName: (raw.vendor_name as string | null)?.trim() || null,
    problem:
      raw.problem === null ? null : oneOf<FolderFileProblem>(FOLDER_FILE_PROBLEMS, raw.problem),
    alreadyPresent: raw.already_present,
    sourceUrl: sourceUrl(raw.source_url),
  };
  if (raw.change !== undefined) file.change = oneOf(["NEW", "CHANGED"] as const, raw.change);
  if (raw.sheets !== undefined) file.sheets = list(raw.sheets).map((sheet) => text(sheet, 200));
  if (raw.not_read === true) file.notRead = true;
  if (role === "FORM_A5") file.formA5 = formA5(raw.form_a5);
  return file;
}

/** Reads a PRISM folder check answer; anything else is rejected. */
export function readFolderCheck(data: unknown): FolderCheck {
  const root = object(data);
  if (root.status === "FAILED")
    return {
      status: "FAILED",
      errorCode: oneOf<FolderCheckError>(FOLDER_CHECK_ERRORS, root.error_code),
    };
  if (root.status !== "READY") throw new Error("Invalid status");
  const folder = object(root.folder);
  return {
    status: "READY",
    checkId: text(root.check_id, 200),
    folder: { id: text(folder.id), name: text(folder.name), url: httpsUrl(folder.url) },
    usedBy: list(root.used_by).map((entry) => {
      const user = object(entry);
      return { procurementId: text(user.procurement_id, 200), name: text(user.name) };
    }),
    files: list(root.files).map(readFolderFile),
  };
}

function readFolderItem(data: unknown): FolderItem {
  const raw = object(data);
  if (typeof raw.readable !== "boolean" || typeof raw.chosen !== "boolean")
    throw new Error("Invalid item");
  const item: FolderItem = {
    id: text(raw.id),
    name: text(raw.name),
    format: oneOf<FolderFileFormat>(FOLDER_FILE_FORMATS, raw.format),
    readable: raw.readable,
    // A file that cannot be read is never chosen.
    chosen: raw.readable && raw.chosen,
  };
  if (raw.before !== undefined) item.before = oneOf(FOLDER_ITEM_BEFORE, raw.before);
  return item;
}

/** Reads a listed folder, before any file is read, or why it could not be listed. */
export function readFolderListing(data: unknown): FolderListAnswer {
  const root = object(data);
  if (root.status === "FAILED")
    return {
      status: "FAILED",
      errorCode: oneOf<FolderCheckError>(FOLDER_CHECK_ERRORS, root.error_code),
    };
  if (root.status !== "LISTED") throw new Error("Invalid status");
  const folder = object(root.folder);
  return {
    status: "LISTED",
    checkId: text(root.check_id, 200),
    folder: { id: text(folder.id), name: text(folder.name), url: httpsUrl(folder.url) },
    usedBy: list(root.used_by).map((entry) => {
      const user = object(entry);
      return { procurementId: text(user.procurement_id, 200), name: text(user.name) };
    }),
    items: list(root.items).map(readFolderItem),
  };
}

/** Reads the answer to taking the files of a check. */
export function readFolderTake(data: unknown): { batchId: string } {
  return { batchId: text(object(data).batch_id, 200) };
}

/**
 * Reads the check of a Drive folder of OE Historis: the same answer without `used_by`, where
 * `already_present` means the contents are already in Bank Data OE.
 */
export function readHistoricalFolderCheck(data: unknown): HistoricalFolderCheck {
  const check = readFolderCheck({ ...object(data), used_by: [] });
  if (check.status === "FAILED") return check;
  return {
    status: "READY",
    checkId: check.checkId,
    folder: check.folder,
    // Only an OE is read here; no Form A5 candidate comes with it.
    files: check.files.map((file) => {
      const { formA5, ...rest } = file;
      void formA5;
      return rest;
    }),
  };
}
