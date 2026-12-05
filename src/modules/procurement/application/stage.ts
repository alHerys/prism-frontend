import { vendorNameKey } from "../../../shared/kernel/vendor-name";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { ProcurementData } from "./queries";

/**
 * The tab Detail Pengadaan opens on: its evaluation once an HEA result has been saved. Only Detail
 * Pengadaan still asks this; the list and the Dashboard show the Tahap Kerja below.
 */
export function currentProcurementStage(
  procurementId: string | undefined,
  snapshots: readonly { procurementId: string; module: string }[],
): "ringkasan" | "hea" {
  return snapshots.some((s) => s.procurementId === procurementId && s.module === "HEA")
    ? "hea"
    : "ringkasan";
}

/**
 * done: finished. pending: the Evaluator has something to do. error: a file could not be read.
 * locked: a condition is missing. todo: open, nothing urgent.
 */
export type WorkStatus = "done" | "pending" | "error" | "locked" | "todo";

/** The status of one Tahap Kerja and its short note. */
export interface WorkStage {
  status: WorkStatus;
  note: string;
}

export interface WorkStages {
  /** Dokumen, with its OE and Vendor rows. */
  documents: WorkStage & { oe: WorkStage; vendors: WorkStage };
  hea: WorkStage;
  priceDeviation: WorkStage;
  /**
   * What-if is a link: open, or closed with its condition. The What-if page also refuses a
   * complete result whose saved inputs cannot be read; that check stays in the HEA module.
   */
  whatIf: { open: true } | { open: false; note: string };
}

export const workStageLabels = {
  documents: "Dokumen",
  hea: "HEA",
  priceDeviation: "Harga Timpang",
} as const;

export type WorkStageKey = keyof typeof workStageLabels;

/** A document taken from a Folder Pengadaan and not finished yet; it counts as a Draft. */
export interface WorkStageDraft {
  procurementId: string;
  kind: "FORM_A5" | "OE" | "OFFER";
  /** Form A5 and Rincian Penawaran: the Vendor, named as its tab. */
  vendorName?: string;
  /** Its file could not be read. */
  failed: boolean;
}

/** What the Pengadaan data alone does not hold. */
export interface WorkStageExtras {
  driveDrafts?: readonly WorkStageDraft[];
  /** Pengadaan whose OE is a Draft in OE Workspace. */
  oeWorkspaceDrafts?: readonly string[];
}

const isCurrent = (d: DocumentRecord) => !d.supersededBy && !d.removedAt;
const isConfirmed = (d: DocumentRecord) => d.status === "CONFIRMED";

/** The first state that applies, most urgent first. */
const first = (...stages: (WorkStage | false)[]) => stages.find(Boolean) as WorkStage;

/**
 * The Tahap Kerja of one Pengadaan, from the data PRISM already has. The conditions are the ones
 * the panels apply: HEA needs a confirmed Form A5; Harga Timpang needs a confirmed OE and a
 * confirmed Rincian Penawaran; What-if needs the latest Hasil Evaluasi HEA to be complete.
 */
export function procurementWorkStages(
  data: ProcurementData,
  procurementId: string,
  extras: WorkStageExtras = {},
): WorkStages {
  const vendors = data.vendors.filter((v) => v.procurementId === procurementId);
  // Newest first, so the OE and the Rincian Penawaran read are the ones Harga Timpang uses.
  const documents = data.documents
    .filter((d) => d.procurementId === procurementId && d.kind !== "HISTORICAL_OE" && isCurrent(d))
    .sort((a, b) => (Date.parse(b.uploadedAt) || 0) - (Date.parse(a.uploadedAt) || 0));
  const drafts = (extras.driveDrafts ?? []).filter((d) => d.procurementId === procurementId);
  const oeDrafting = extras.oeWorkspaceDrafts?.includes(procurementId) ?? false;

  const oeDocument = documents.find((d) => d.kind === "OE");
  const oeDrafts = drafts.filter((d) => d.kind === "OE");
  const oeConfirmed = oeDocument !== undefined && isConfirmed(oeDocument);
  const oe = first(
    oeDrafts.some((d) => d.failed) && { status: "error", note: "Gagal dibaca" },
    ((oeDocument && !oeConfirmed) || oeDrafts.length > 0) && {
      status: "pending",
      note: "Perlu diperiksa",
    },
    oeConfirmed && { status: "done", note: "Terkonfirmasi" },
    oeDrafting && { status: "pending", note: "Draft di OE Workspace" },
    { status: "todo", note: "Belum ada" },
  );

  const vendorDocuments = documents.filter((d) => d.kind === "FORM_A5" || d.kind === "OFFER");
  const vendorDrafts = drafts.filter((d) => d.kind !== "OE");
  const vendorDraftCount =
    vendorDocuments.filter((d) => !isConfirmed(d)).length +
    vendorDrafts.filter((d) => !d.failed).length;
  // A Draft counts as the document its Vendor has, whether uploaded or taken from a folder.
  const has = (kind: string, vendor: { id: string; name: string }) =>
    vendorDocuments.some((d) => d.kind === kind && d.vendorId === vendor.id) ||
    vendorDrafts.some(
      (d) =>
        d.kind === kind &&
        d.vendorName !== undefined &&
        vendorNameKey(d.vendorName) === vendorNameKey(vendor.name),
    );
  const lacking = vendors.some((v) => !has("FORM_A5", v) || !has("OFFER", v));
  const vendorRow = first(
    vendorDrafts.some((d) => d.failed) && { status: "error", note: "Gagal dibaca" },
    vendorDraftCount > 0 && { status: "pending", note: `${vendorDraftCount} perlu diperiksa` },
    lacking && { status: "pending", note: "Dokumen kurang" },
    !vendors.length && { status: "todo", note: "Belum ada" },
    { status: "done", note: `${vendors.length} vendor` },
  );

  const draftCount = documents.filter((d) => !isConfirmed(d)).length + drafts.length;
  const total = documents.length + drafts.length;
  const documentStage = first(
    (oe.status === "error" || vendorRow.status === "error") && {
      status: "error",
      note: "Gagal dibaca",
    },
    draftCount > 0 && { status: "pending", note: `${draftCount} dari ${total} perlu diperiksa` },
    lacking && { status: "pending", note: "Dokumen kurang" },
    oe.status === "pending" && oe,
    oeConfirmed && vendorRow.status === "done" && { status: "done", note: "Terkonfirmasi" },
    !total && !oeDrafting && !vendors.length && { status: "todo", note: "Belum ada dokumen" },
    !oeConfirmed && { status: "todo", note: "Belum ada OE" },
    { status: "todo", note: "Belum ada vendor" },
  );

  // The latest Hasil Evaluasi HEA, picked as What-if picks its Titik Awal.
  const latestHea = data.snapshots
    .filter((s) => s.procurementId === procurementId && s.module === "HEA")
    .reduce<Snapshot | undefined>(
      (latest, s) =>
        !latest || Date.parse(s.createdAt) > Date.parse(latest.createdAt) ? s : latest,
      undefined,
    );
  const heaReady = documents.some((d) => d.kind === "FORM_A5" && isConfirmed(d));
  const hea = first(
    !heaReady && { status: "locked", note: "Butuh Form A5 terkonfirmasi" },
    latestHea?.status === "COMPLETE" && { status: "done", note: "Hasil lengkap" },
    latestHea?.status === "PARTIAL" && { status: "pending", note: "Peringkat Parsial" },
    { status: "todo", note: "Isi Preferensi" },
  );

  const offersReady = vendors.filter((v) => {
    const offer = documents.find((d) => d.kind === "OFFER" && d.vendorId === v.id);
    return offer !== undefined && isConfirmed(offer);
  }).length;
  const priceDeviation = first(
    !oeConfirmed && { status: "locked", note: "Butuh OE terkonfirmasi" },
    !offersReady && { status: "locked", note: "Butuh Rincian Penawaran terkonfirmasi" },
    {
      status: offersReady === vendors.length ? "done" : "todo",
      note: `${offersReady} dari ${vendors.length} vendor`,
    },
  );

  return {
    documents: { ...documentStage, oe, vendors: vendorRow },
    hea,
    priceDeviation,
    whatIf:
      latestHea?.status === "COMPLETE"
        ? { open: true }
        : {
            open: false,
            note: latestHea ? "Peringkat Parsial" : "Butuh Hasil Evaluasi HEA",
          },
  };
}

/** The Tahap Kerja in their order, Dokumen with its OE and Vendor rows. */
export function workStageList(stages: WorkStages) {
  const { oe, vendors, ...documents } = stages.documents;
  return (["documents", "hea", "priceDeviation"] as const).map((key) => ({
    key,
    label: workStageLabels[key],
    ...(key === "documents"
      ? {
          ...documents,
          rows: [
            { label: "OE", ...oe },
            { label: "Vendor", ...vendors },
          ],
        }
      : stages[key]),
  }));
}
