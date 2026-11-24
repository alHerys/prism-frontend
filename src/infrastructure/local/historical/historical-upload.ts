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
 * Every Item Pekerjaan of a read OE that has a Satuan, with its Harga Satuan Material and Jasa as
 * printed. Bab and Kelompok Pekerjaan carry no Satuan; an empty price stays absent.
 */
export function historicalItemsOf(
  sheet: SpreadsheetSheet,
  document: Pick<LocalDocumentRecord, "id" | "name">,
): HistoricalItem[] {
  return sheet.rows.flatMap((row, index) => {
    const unit = printed(row.unit)?.trim();
    if (row.kind !== "ITEM" || !unit) return [];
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

/**
 * Upload of an OE Historis: read with the OE reader, kept apart from every Pengadaan. A file whose
 * contents are already in Bank Data OE is refused.
 */
export function createHistoricalUploads(store: LocalStore) {
  const sources = new Map<string, DocumentSource>();
  return {
    sources: () => [...sources.values()].map(copy),
    upload: async (file: BinarySource, progress: (label: string) => void) => {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size <= 0 || file.size > MAX_SIZE)
        throw new DomainError("INVALID_FILE", OE_PREPARATION.invalidFile);
      progress("Memeriksa berkas");
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size)
        throw new DomainError("INVALID_FILE", OE_PREPARATION.sizeMismatch);
      const hash = await sha256(bytes);
      const present = () =>
        store.state.documents.some(
          (d) => d.kind === "HISTORICAL_OE" && d.sha256 === hash && !d.removedAt,
        );
      if (present()) throw new DomainError("DUPLICATE", "Sudah ada di Bank Data OE.");
      progress(OE_PREPARATION.progress);
      const sheets = await OE_PREPARATION.parse(bytes);
      return store.transaction(() => {
        // The same file may have been taken while this one was read.
        if (present()) throw new DomainError("DUPLICATE", "Sudah ada di Bank Data OE.");
        const fixture = registry.find((f) => f.kind === "HISTORICAL_OE" && f.sha256 === hash);
        const id = store.id("doc");
        const fixtureId = fixture?.id ?? `history-source-${id}`;
        if (!fixture)
          sources.set(fixtureId, {
            id: fixtureId,
            name: file.name,
            path: URL.createObjectURL(
              new Blob([bytes], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              }),
            ),
            kind: "HISTORICAL_OE",
          });
        const document = historicalDocument(id, fixtureId, file.name, hash, sheets[0]);
        store.state.documents.unshift(document);
        store.event({ module: "BANK", type: "UPLOADED", summary: `${file.name} selesai dibaca` });
        store.emit();
        return copy(document);
      });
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
