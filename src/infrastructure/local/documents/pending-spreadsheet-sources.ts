import type { BinarySource, StoredFile } from "../../../shared/kernel/binary-source";
import type { SpreadsheetSheet } from "../../../modules/documents/domain/spreadsheet";
import type {
  PreparedSpreadsheet,
  ReadingWatch,
} from "../../../modules/documents/application/spreadsheet-ports";

export interface PendingSource {
  name: string;
  bytes: ArrayBuffer;
  sha256: string;
  sheets: SpreadsheetSheet[];
  /** The server already keeps these bytes. */
  stored?: { driveFileId: string };
  /** The server keeps these bytes as a stored upload the reading named (server runtime). */
  upload?: StoredFile;
}

export interface PreparationProfile {
  prefix: string;
  invalidFile: string;
  sizeMismatch: string;
  progress: string;
  /** The file extensions taken, lower case; `.xlsx` when absent. */
  extensions?: readonly string[];
  /** The largest file taken, in bytes; 10 MiB when absent. */
  maxBytes?: number;
  parse(bytes: ArrayBuffer): Promise<SpreadsheetSheet[]>;
}

/** Lowercase hex SHA-256 of a file's bytes. */
export async function sha256Of(bytes: ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** The detail tables a reader found in a file, and the one it chose when it chose one. */
export interface SpreadsheetReading {
  sheets: SpreadsheetSheet[];
  sheetId?: string;
  /** The stored upload the server's reader read, which saving names again. */
  upload?: StoredFile;
}

/**
 * Temporary imports belong to one adapter instance, until publication or release. `read` reads
 * the tables, telling a `watch` its steps when it reports them; by default the profile's browser
 * reader does.
 */
export function createPendingSpreadsheetSources(
  profile: PreparationProfile,
  read: (
    bytes: ArrayBuffer,
    file: BinarySource,
    watch?: ReadingWatch,
  ) => Promise<SpreadsheetReading> = async (bytes) => ({ sheets: await profile.parse(bytes) }),
) {
  let sequence = 0;
  const pending = new Map<string, PendingSource>();
  return {
    get: (id: string) => pending.get(id),
    release: (id: string) => {
      pending.delete(id);
    },
    prepare: async (
      file: BinarySource,
      progress: (label: string) => void,
      watch?: ReadingWatch,
    ): Promise<PreparedSpreadsheet> => {
      const name = file.name.toLowerCase();
      if (
        !(profile.extensions ?? [".xlsx"]).some((extension) => name.endsWith(extension)) ||
        file.size <= 0 ||
        file.size > (profile.maxBytes ?? 10 * 1024 * 1024)
      )
        throw new Error(profile.invalidFile);
      progress(profile.progress);
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size) throw new Error(profile.sizeMismatch);
      const { sheets, sheetId, upload } = await read(bytes, file, watch);
      // A reading stopped by its caller keeps nothing.
      watch?.signal?.throwIfAborted();
      // The sender hashed the bytes of a stored upload already.
      const sha256 = upload?.sha256 ?? (await sha256Of(bytes));
      const id = `${profile.prefix}${++sequence}`;
      pending.set(id, {
        name: file.name,
        bytes,
        sha256,
        sheets,
        ...(file.stored ? { stored: { ...file.stored } } : {}),
        ...(upload ? { upload: { ...upload } } : {}),
      });
      return {
        id,
        name: file.name,
        sheets: sheets.map((s) => ({ id: s.id, name: s.name, rows: s.rows.length, table: s })),
        ...(sheetId ? { sheetId } : {}),
      };
    },
  };
}
