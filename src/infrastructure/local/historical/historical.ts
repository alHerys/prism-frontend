import { estimateMedian } from "../../../modules/historical-prices/infrastructure/median-estimator";
import {
  reviewedMetadata,
  assertPublishable,
} from "../../../modules/historical-prices/domain/publication";
import type { Estimate } from "../../../modules/historical-prices/domain/models";
import { referencePrice } from "../../../modules/historical-prices/infrastructure/reference-price";
import { snapshot } from "../evaluations/snapshots";
import type { LocalStore } from "../state/store";
import type { LocalDocumentRecord } from "../state/state";
import { DomainError, copy, requireText } from "../../../shared/kernel/validation";
export async function setHistoricalMetadata(
  store: LocalStore,
  id: string,
  input: {
    functionName: string;
    period: string;
  },
  expectedRevision: number,
) {
  const d = store.doc(id);
  store.check(d.revision, expectedRevision);
  const patch = reviewedMetadata(d, input);
  if (!patch) return copy(d);
  Object.assign(d, patch);
  store.emit();
  return copy(d);
}
export async function publishHistory(store: LocalStore, id: string, expectedRevision: number) {
  const d = store.doc(id);
  store.check(d.revision, expectedRevision);
  assertPublishable(d);
  publishDocument(store, d);
  store.emit();
  return copy(d);
}
/** Publishes a confirmed OE Historis: each Item Pekerjaan read from it becomes a Referensi. */
export function publishDocument(
  store: LocalStore,
  d: LocalDocumentRecord & { functionName: string; period: string },
) {
  d.published = true;
  // Every Item Pekerjaan read from the file becomes one Referensi Historis; publishing again after
  // a correction replaces the references of the earlier publication.
  store.state.historicalItems = store.state.historicalItems.filter(
    (item) => item.documentId !== d.id,
  );
  for (const item of d.historicalItems ?? [])
    store.state.historicalItems.push({
      ...copy(item),
      id: store.id("reference"),
      documentId: d.id,
      documentName: d.name,
      functionName: d.functionName,
      period: d.period,
    });
  store.event({
    module: "BANK",
    type: "PUBLISHED",
    summary: `${d.name} dipublikasikan`,
  });
}
export async function setComparable(store: LocalStore, id: string, value: boolean) {
  const item = store.state.historicalItems.find((i) => i.id === id);
  if (!item) throw new DomainError("NOT_FOUND", "Referensi tidak ditemukan.");
  item.comparable = value;
  store.emit();
}
export async function estimate(
  store: LocalStore,
  input: { description: string; unit: string; quantity: string; referenceIds: string[] },
) {
  return buildEstimate(store, input);
}
export function buildEstimate(
  store: LocalStore,
  input: {
    description: string;
    unit: string;
    quantity: string;
    referenceIds: string[];
  },
) {
  requireText(input.description, "Uraian kebutuhan");
  // Selection belongs to the application: callers cannot silently omit an available reference.
  const refs = store.state.historicalItems.filter((item) => item.unit === input.unit);
  const values = estimateMedian(refs.map(referencePrice), input.quantity);
  const e: Estimate = {
    ...input,
    referenceIds: refs.map((item) => item.id),
    referencePrices: Object.fromEntries(refs.map((item) => [item.id, referencePrice(item)])),
    id: store.id("estimate"),
    unitPrice: values.unitPrice,
    total: values.total,
    min: values.min,
    max: values.max,
    median: values.median,
    createdAt: new Date().toISOString(),
  };
  store.state.estimates.unshift(e);
  store.event({
    module: "BANK",
    type: "ESTIMATED",
    summary: `Estimasi ${input.description} selesai`,
  });
  store.emit();
  return copy(e);
}
export async function createBankSnapshot(store: LocalStore, referenceIds: string[]) {
  return buildBankSnapshot(store, referenceIds);
}
export function buildBankSnapshot(store: LocalStore, referenceIds: string[]) {
  const refs = [...new Set(referenceIds)].map((id) =>
    store.state.historicalItems.find((i) => i.id === id),
  );
  if (!refs.length || refs.some((i) => !i || !i.comparable))
    throw new DomainError(
      "INSUFFICIENT_DATA",
      "Pilih referensi yang telah diperiksa kesebandingannya.",
    );
  return snapshot(store, {
    procurementId: "proc-tank",
    module: "BANK",
    status: "COMPLETE",
    excluded: [],
    rows: refs.map((i) => ({
      description: i!.description,
      unit: i!.unit,
      offer: referencePrice(i!),
      source: `${i!.documentName} · ${i!.source} · ${i!.period}`,
    })),
    inputs: { references: copy(refs) },
    policy:
      "Referensi harga historis terpilih. Kesebandingan dinyatakan evaluator; bukan harga pasar.",
  });
}
