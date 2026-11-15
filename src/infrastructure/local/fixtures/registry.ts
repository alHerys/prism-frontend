import type { DocumentKind, Source } from "../../../modules/documents/domain/models";
import entries from "./file-registry.json";
import { SYNTHETIC_PRICE_ROWS } from "./synthetic/price-files";
import type { PriceFileRow } from "./synthetic/price-files";

/** A registered line: a Komponen Item, or a Bab, Kelompok Pekerjaan or Keterangan line. */
export type RegisteredRow = Partial<PriceFileRow> & { id: string; description: string };

export interface RegisteredFile {
  id: string;
  name: string;
  path: string;
  kind: DocumentKind;
  sha256: string;
  scenario?: string;
  vendorName?: string | null;
  period?: string;
  values?: Record<string, string>;
  sources: Source[];
  warnings: string[];
  groups: string[];
  rows?: RegisteredRow[];
}

/**
 * Every downloadable source file with its SHA-256 and the reading it gives. A synthetic OE or
 * Penawaran keeps only its name and SHA-256 in `file-registry.json`; its lines and sources come
 * from the synthetic data module.
 */
export const registry: RegisteredFile[] = (entries as RegisteredFile[]).map((entry) =>
  Object.hasOwn(SYNTHETIC_PRICE_ROWS, entry.id)
    ? { ...entry, ...SYNTHETIC_PRICE_ROWS[entry.id] }
    : entry,
);
