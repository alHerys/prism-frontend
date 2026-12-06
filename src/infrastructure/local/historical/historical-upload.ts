import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { DocumentSource } from "../../../modules/documents/application/ports";
import type { SpreadsheetSheet } from "../../../modules/documents/domain/spreadsheet";
import type { HistoricalItem } from "../../../modules/historical-prices/domain/models";
import { DomainError, copy } from "../../../shared/kernel/validation";
import { FUNGSI, type Fungsi } from "../../../shared/kernel/fungsi";
import { OE_PREPARATION } from "../documents/owner-estimate";
import { registry } from "../fixtures/registry";
import type { LocalDocumentRecord } from "../state/state";
import type { LocalStore } from "../state/store";

const MAX_SIZE = 10 * 1024 * 1024;

async function sha256(bytes: ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const printed = (amount: { state: string; value: string | null } | undefined) =>
  amount?.state === "VALUE" && amount.value !== null ? amount.value : undefined;

/**
 * Every Item Pekerjaan of a read OE that has a Satuan, with its Volume, the uraian of its parent
 * row (its Kelompok), and its Harga Satuan Material and Jasa as printed. Bab and Kelompok Pekerjaan
 * carry no Satuan; an empty Volume, Kelompok or price stays absent.
 */
export function historicalItemsOf(
  sheet: SpreadsheetSheet,
  document: Pick<LocalDocumentRecord, "id" | "name">,
): HistoricalItem[] {
  const descriptionOf = new Map(sheet.rows.map((row) => [row.id, row.description]));
  return sheet.rows.flatMap((row, index) => {
    const unit = printed(row.unit)?.trim();
    if (row.kind !== "ITEM" || !unit) return [];
    const volume = printed(row.volume);
    const group = row.parentId === undefined ? undefined : descriptionOf.get(row.parentId);
    const material = printed(row.unitPrice?.material);
    const service = printed(row.unitPrice?.services);
    return [
      {
        id: `${document.id}-item-${index}`,
        documentId: document.id,
        documentName: document.name,
        description: row.description,
        functionName: "",
        period: "",
        unit,
        ...(volume === undefined ? {} : { volume }),
        ...(group?.trim() ? { group } : {}),
        ...(material === undefined ? {} : { material }),
        ...(service === undefined ? {} : { service }),
        source: `${sheet.name} · ${row.descriptionCells[0] ?? `baris ${row.sourceRow}`}`,
        comparable: false,
      },
    ];
  });
}

/**
 * The Fungsi a kop names: a text cell that, trimmed, is exactly one of the 15 Fungsi. None, or
 * more than one, leaves the Fungsi for the Evaluator to pick.
 */
export function kopFungsi(heading: readonly string[] = []): Fungsi | undefined {
  const named = new Set(
    heading.flatMap((text) => FUNGSI.filter((fungsi) => fungsi === text.trim())),
  );
  return named.size === 1 ? [...named][0] : undefined;
}

/** Whether contents (SHA-256) are already in Bank Data OE as an OE Historis. */
export function inBank(store: LocalStore, hash: string) {
  return store.state.documents.some(
    (d) => d.kind === "HISTORICAL_OE" && d.sha256 === hash && !d.removedAt,
  );
}

const ALREADY_IN_BANK = "Sudah ada di Bank Data OE.";

/**
 * Upload of an OE Historis: read with the OE reader, kept apart from every Pengadaan. A file whose
 * contents are already in Bank Data OE is refused. Several files are kept all or nothing.
 */
export function createHistoricalUploads(store: LocalStore) {
  const sources = new Map<string, DocumentSource>();
  /** Checks and reads one file; nothing is kept yet. */
  async function read(file: BinarySource, progress: (label: string) => void) {
    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size <= 0 || file.size > MAX_SIZE)
      throw new DomainError("INVALID_FILE", OE_PREPARATION.invalidFile);
    progress("Memeriksa berkas");
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength !== file.size)
      throw new DomainError("INVALID_FILE", OE_PREPARATION.sizeMismatch);
    const hash = await sha256(bytes);
    if (inBank(store, hash)) throw new DomainError("DUPLICATE", ALREADY_IN_BANK);
    progress(OE_PREPARATION.progress);
    const sheets = await OE_PREPARATION.parse(bytes);
    return { name: file.name, bytes, hash, sheet: sheets[0] };
  }
  /** Keeps every read file as a Draft in one transaction, or none of them. */
  function keep(files: Awaited<ReturnType<typeof read>>[]) {
    return store.transaction(() => {
      // The same file may have been taken while these were read, or be twice in this batch.
      const hashes = files.map((file) => file.hash);
      if (hashes.some((hash, index) => inBank(store, hash) || hashes.indexOf(hash) !== index))
        throw new DomainError("DUPLICATE", ALREADY_IN_BANK);
      const documents = files.map(({ name, bytes, hash, sheet }) => {
        const fixture = registry.find((f) => f.kind === "HISTORICAL_OE" && f.sha256 === hash);
        const id = store.id("doc");
        const fixtureId = fixture?.id ?? `history-source-${id}`;
        if (!fixture)
          sources.set(fixtureId, {
            id: fixtureId,
            name,
            path: URL.createObjectURL(
              new Blob([bytes], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              }),
            ),
            kind: "HISTORICAL_OE",
          });
        const document = historicalDocument(id, fixtureId, name, hash, sheet);
        store.state.documents.unshift(document);
        store.event({ module: "BANK", type: "UPLOADED", summary: `${name} selesai dibaca` });
        return document;
      });
      store.emit();
      return documents.map(copy);
    });
  }
  return {
    sources: () => [...sources.values()].map(copy),
    upload: async (file: BinarySource, progress: (label: string) => void) =>
      keep([await read(file, progress)])[0],
    uploadMany: async (files: BinarySource[]) => {
      const readFiles: Awaited<ReturnType<typeof read>>[] = [];
      for (const file of files) readFiles.push(await read(file, () => undefined));
      return keep(readFiles);
    },
  };
}

/** An OE Historis Draft from its read detail table. */
export function historicalDocument(
  id: string,
  fixtureId: string,
  name: string,
  hash: string,
  sheet: SpreadsheetSheet,
): LocalDocumentRecord {
  const historicalItems = historicalItemsOf(sheet, { id, name });
  const functionName = kopFungsi(sheet.heading);
  return {
    id,
    // An OE Historis belongs to no Pengadaan.
    procurementId: "",
    kind: "HISTORICAL_OE",
    fixtureId,
    sha256: hash,
    name,
    uploadedAt: new Date().toISOString(),
    revision: 1,
    status: "REVIEW_REQUIRED",
    warnings: copy(sheet.warnings),
    acknowledged: false,
    sources: historicalItems.map((item) => ({
      field: item.id,
      location: item.source,
      quote: `${item.description} · ${item.unit}`,
    })),
    groups: [],
    pairs: [],
    published: false,
    historicalItems,
    ...(functionName ? { functionName } : {}),
  };
}
