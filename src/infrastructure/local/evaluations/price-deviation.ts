import { toDocument, toLocalDocument } from "../documents/document-mapping";
import { ensureCurrentDocument } from "../../../modules/documents/domain/replacement";
import {
  selectedGroup,
  reviewedPairs,
  confirmedPairs,
} from "../../../modules/price-deviation/domain/review";
import { registry } from "../fixtures/registry";
import type { PricePair } from "../../../modules/price-deviation/domain/models";
import { pairFixtures } from "../fixtures/prepared";
import { snapshot } from "./snapshots";
import { calculatePriceDeviation } from "./price-calculation";
import type { PriceLine } from "./price-calculation";
import type { LocalStore } from "../state/store";
import { DomainError, copy } from "../../../shared/kernel/validation";
import type { SpreadsheetSheet } from "../../../modules/documents/domain/spreadsheet";
/**
 * A registry line. OE lines carry the volume; a line may carry its printed numbering and depth,
 * and a heading line (Bab, Kelompok Pekerjaan, Keterangan) is marked as a group without prices.
 */
type FixtureRow = {
  id: string;
  description: string;
  category?: string;
  unit?: string;
  source?: string;
  volume?: string;
  number?: string;
  level?: number;
  group?: boolean;
};
export async function selectGroup(
  store: LocalStore,
  id: string,
  group: string,
  expectedRevision: number,
) {
  const d = store.doc(id);
  ensureCurrentDocument(d);
  store.check(d.revision, expectedRevision);
  const selected = selectedGroup(toDocument(d), group);
  if (!selected) return copy(d);
  Object.assign(d, toLocalDocument(selected));
  store.emit();
  return copy(d);
}
export async function reviewPairs(
  store: LocalStore,
  id: string,
  pairs: PricePair[],
  expectedRevision: number,
) {
  const d = store.doc(id);
  ensureCurrentDocument(d);
  store.check(d.revision, expectedRevision);
  const reviewed = reviewedPairs(
    toDocument(d),
    pairs,
    pairFixtures(d.fixtureId).map((pair) => pair.id),
  );
  if (!reviewed) return copy(d);
  Object.assign(d, toLocalDocument(reviewed));
  store.event({
    procurementId: d.procurementId,
    module: "PRICE_DEVIATION",
    type: "CORRECTED",
    summary: `Pasangan ${d.name} diperbarui`,
  });
  store.emit();
  return copy(d);
}
export async function confirmPairs(
  store: LocalStore,
  id: string,
  expectedRevision: number,
  acknowledged = false,
) {
  const d = store.doc(id);
  ensureCurrentDocument(d);
  store.check(d.revision, expectedRevision);
  const confirmed = confirmedPairs(toDocument(d), acknowledged, "Harga satuan material dan jasa");
  if (!confirmed) return copy(d);
  Object.assign(d, toLocalDocument(confirmed));
  store.event({
    procurementId: d.procurementId,
    module: "PRICE_DEVIATION",
    type: "CONFIRMED",
    summary: `Pasangan ${d.name} dikonfirmasi`,
  });
  store.emit();
  return copy(d);
}
type Doc = ReturnType<LocalStore["doc"]>;
const descriptions = (pairs: readonly PricePair[]) => pairs.map((p) => p.description);

/**
 * The lines of a registered example OE: its printed order, numbering and volume, with the prices of
 * each confirmed Pasangan Item. Unconfirmed pairs are not evaluated.
 */
function registeredLines(oe: Doc, offer: Doc, oeRows: FixtureRow[], offerRows: FixtureRow[]) {
  const selected = offer.pairs.filter((p) => p.confirmed && p.matched);
  if (!selected.length) throw new DomainError("PAIR_REQUIRED", "Tidak ada pasangan terkonfirmasi.");
  const sameItem = (p: PricePair, row?: FixtureRow) =>
    !!row &&
    !row.group &&
    p.description === row.description &&
    p.category === row.category &&
    p.unit === row.unit;
  if (
    selected.some(
      (p) =>
        !sameItem(
          p,
          oeRows.find((row) => row.id === p.id),
        ) ||
        !sameItem(
          p,
          offerRows.find((row) => row.id === p.id),
        ),
    )
  )
    throw new DomainError(
      "UNAVAILABLE",
      "Pasangan Item tidak sesuai baris OE dan Penawaran. Periksa kembali data.",
    );
  // The OE gives the printed order, numbering and volume; the confirmed pair gives the prices.
  const lines = oeRows.flatMap((row): PriceLine[] => {
    if (row.group)
      return typeof row.level === "number"
        ? [{ group: true, description: row.description, number: row.number, level: row.level }]
        : [];
    const p = selected.find((pair) => pair.id === row.id);
    if (!p) return [];
    return [
      {
        description: p.description,
        category: p.category,
        unit: p.unit,
        volume: row.volume,
        oe: p.oe,
        offer: p.offer,
        source: `${oe.name} · ${row.source} / ${offer.name} · ${offerRows.find((r) => r.id === p.id)?.source}`,
        number: row.number,
        level: row.level,
      },
    ];
  });
  return { lines, excluded: descriptions(offer.pairs.filter((p) => !p.confirmed)) };
}

/**
 * The lines of an OE read from its confirmed table. The example Pasangan Item belong to the
 * registered example OE only, so here every Komponen Item of the Penawaran is Belum Dapat
 * Dievaluasi; the Kelompok of the OE keep their place.
 */
function tableLines(table: SpreadsheetSheet, pairs: readonly PricePair[]) {
  const lines = table.rows.flatMap((row): PriceLine[] =>
    row.kind === "CATEGORY"
      ? [{ group: true, description: row.description, number: row.number, level: row.level }]
      : [],
  );
  return { lines, excluded: descriptions(pairs) };
}

/**
 * Harga Timpang for every Penawaran of the Pengadaan once an OE that is not a registered example
 * file is confirmed, as the server works it out. A Penawaran not ready yet gets none.
 */
export function evaluateConfirmedOe(store: LocalStore, documentId: string) {
  const oe = store.doc(documentId);
  if (oe.kind !== "OE" || registry.some((file) => file.id === oe.fixtureId && file.kind === "OE"))
    return;
  for (const vendor of store.state.vendors.filter((v) => v.procurementId === oe.procurementId)) {
    const offer = store.state.documents.find(
      (d) =>
        d.procurementId === oe.procurementId &&
        d.vendorId === vendor.id &&
        d.kind === "OFFER" &&
        !d.removedAt &&
        !d.supersededBy,
    );
    if (!offer) continue;
    try {
      buildDeviation(store, oe.procurementId, oe.id, offer.id);
    } catch {
      // Harga Timpang waits until this Penawaran is ready.
    }
  }
}

export async function evaluateDeviation(
  store: LocalStore,
  procurementId: string,
  oeId: string,
  offerId: string,
) {
  return buildDeviation(store, procurementId, oeId, offerId);
}
export function buildDeviation(
  store: LocalStore,
  procurementId: string,
  oeId: string,
  offerId: string,
) {
  store.proc(procurementId);
  const oe = store.doc(oeId),
    offer = store.doc(offerId);
  ensureCurrentDocument(oe);
  ensureCurrentDocument(offer);
  if (
    oe.procurementId !== procurementId ||
    offer.procurementId !== procurementId ||
    oe.kind !== "OE" ||
    offer.kind !== "OFFER"
  )
    throw new DomainError("WRONG_SCOPE", "Pilih OE dan penawaran dalam pengadaan ini.");
  const oeSource = registry.find((file) => file.id === oe.fixtureId && file.kind === "OE");
  // An OE that is not a registered example file, such as one from OE Workspace, is read from the
  // table confirmed for it; it has no price group to choose.
  const oeTable =
    oeSource || !oe.ownerEstimate
      ? undefined
      : (oe.ownerEstimate.reviewed ?? oe.ownerEstimate.candidate);
  if (
    oe.status !== "CONFIRMED" ||
    offer.status !== "CONFIRMED" ||
    (!oeTable && oe.selectedGroup !== "Harga satuan material dan jasa") ||
    offer.selectedGroup !== "Harga satuan material dan jasa"
  )
    throw new DomainError("CONFIRMATION_REQUIRED", "Pilih kelompok dan konfirmasi kedua sumber.");
  const vendor = store.state.vendors.find(
    (v) => v.id === offer.vendorId && v.procurementId === procurementId,
  );
  if (!vendor)
    throw new DomainError("WRONG_SCOPE", "Penawaran harus dimiliki vendor dalam pengadaan ini.");
  const offerSource = registry.find((file) => file.id === offer.fixtureId && file.kind === "OFFER");
  if ((!oeSource && !oeTable) || !offerSource)
    throw new DomainError("UNAVAILABLE", "Sumber evaluasi belum tersedia.");
  const offerRows = (offerSource.rows ?? []) as FixtureRow[];
  const { lines, excluded } = oeTable
    ? tableLines(oeTable, offer.pairs)
    : registeredLines(oe, offer, (oeSource!.rows ?? []) as FixtureRow[], offerRows);
  const priced = calculatePriceDeviation(lines);
  return snapshot(store, {
    procurementId,
    module: "PRICE_DEVIATION",
    vendorId: vendor.id,
    vendorName: vendor.name,
    rows: priced.rows,
    summary: priced.summary,
    excluded,
    status: excluded.length ? "PARTIAL" : "COMPLETE",
    inputs: { oe: copy(oe), offer: copy(offer) },
    policy:
      "Harga penawaran > 110% OE diklasifikasikan timpang. Material dan jasa ditinjau terpisah.",
  });
}
