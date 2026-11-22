import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { SpreadsheetSheet } from "../../../modules/documents/domain/spreadsheet";
import type { PreparedSpreadsheet } from "../../../modules/documents/application/spreadsheet-ports";

export interface PendingSource {
  name: string;
  bytes: ArrayBuffer;
  sha256: string;
  sheets: SpreadsheetSheet[];
  /** The server already keeps these bytes. */
  stored?: { driveFileId: string };
}

export interface PreparationProfile {
  prefix: string;
  invalidFile: string;
  sizeMismatch: string;
  progress: string;
  parse(bytes: ArrayBuffer): Promise<SpreadsheetSheet[]>;
}

/** Temporary imports belong to one adapter instance, until publication or release. */
export function createPendingSpreadsheetSources(profile: PreparationProfile) {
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
    ): Promise<PreparedSpreadsheet> => {
      if (
        !file.name.toLowerCase().endsWith(".xlsx") ||
        file.size <= 0 ||
        file.size > 10 * 1024 * 1024
      )
        throw new Error(profile.invalidFile);
      progress(profile.progress);
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size) throw new Error(profile.sizeMismatch);
      const sheets = await profile.parse(bytes);
      const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const id = `${profile.prefix}${++sequence}`;
      pending.set(id, {
        name: file.name,
        bytes,
        sha256,
        sheets,
        ...(file.stored ? { stored: { ...file.stored } } : {}),
      });
      return {
        id,
        name: file.name,
        sheets: sheets.map((s) => ({ id: s.id, name: s.name, rows: s.rows.length, table: s })),
      };
    },
  };
}
