import { copy } from "../../../shared/kernel/validation";
import { vendorNameKey } from "../../../shared/kernel/vendor-name";
import { reconciledA5Values } from "../domain/cost-components";
import { asIntakeBatch, driveItemStatus, finishedStatus, formA5Of } from "../domain/drive-batch";
import type { DriveA5Item, DriveBatch, DriveSheetItem } from "../domain/drive-batch";
import { intakeConflicts, intakeWarnings, validateIntakeDraft } from "../domain/intake";
import { a5Keys } from "../domain/models";
import type { DriveBatchUseCases, OfferVendor } from "./drive-batch-commands";
import type { DriveBatchStore, DriveFolderPort } from "./folder-ports";
import type { A5ExtractionPort, A5PublicationPort, IntakeAssets } from "./intake-ports";
import type { OfferSpreadsheetPort } from "./offer-spreadsheet-ports";
import type { OwnerEstimatePort } from "./owner-estimate-ports";
import { refuseOeDuringWorkspaceDraft } from "./owner-estimate-draft";
import type { OeWorkspaceDraftCheck } from "./owner-estimate-draft";
import type { ReviewWorkflow } from "./ports";
import type { ProcurementGateway } from "../../procurement/application/ports";

export interface DriveBatchDependencies {
  store: DriveBatchStore;
  assets: Pick<IntakeAssets, "file">;
  extraction: A5ExtractionPort;
  /** The publication of the Form A5 upload batch, so Vendor and conflict rules stay the same. */
  publication: A5PublicationPort;
  drive: Pick<DriveFolderPort, "source" | "skip">;
  /** "Tambah vendor", for a Rincian Penawaran whose Vendor the Pengadaan does not have yet. */
  vendors: Pick<ProcurementGateway, "addVendor">;
  /** The OE and Rincian Penawaran are read and saved as an upload of them is. */
  ownerEstimate: OwnerEstimatePort;
  offerSpreadsheet: OfferSpreadsheetPort;
  reviewWorkflow?: ReviewWorkflow;
  /** Refuses the OE of a Pengadaan that has an OE Workspace Draft. */
  oeWorkspaceDraft?: OeWorkspaceDraftCheck;
}

export function createDriveBatchUseCases({
  store,
  assets,
  extraction,
  publication,
  drive,
  ownerEstimate,
  offerSpreadsheet,
  vendors,
  reviewWorkflow = "SEPARATE_CONFIRMATION",
  oeWorkspaceDraft,
}: DriveBatchDependencies): DriveBatchUseCases {
  const find = (batchId: string) => store.getSnapshot().batches.find((b) => b.id === batchId);
  function formA5(batchId: string, itemId: string): DriveA5Item {
    const item = find(batchId)?.items.find((entry) => entry.id === itemId);
    if (item?.kind !== "FORM_A5") throw new Error("Form A5 tidak ditemukan.");
    return item;
  }
  function change(batchId: string, itemId: string, patch: Partial<DriveA5Item>) {
    const data = copy(store.getSnapshot());
    const item = data.batches.find((b) => b.id === batchId)?.items.find((i) => i.id === itemId);
    if (item?.kind !== "FORM_A5") return;
    Object.assign(item, patch);
    store.replace(data);
  }
  function sheetItem(batchId: string, itemId: string): DriveSheetItem {
    const item = find(batchId)?.items.find((entry) => entry.id === itemId);
    if (item?.kind !== "OE" && item?.kind !== "OFFER")
      throw new Error("OE atau Rincian Penawaran tidak ditemukan.");
    return item;
  }
  function changeSheet(batchId: string, itemId: string, patch: Partial<DriveSheetItem>) {
    const data = copy(store.getSnapshot());
    const item = data.batches.find((b) => b.id === batchId)?.items.find((i) => i.id === itemId);
    if (item?.kind !== "OE" && item?.kind !== "OFFER") return;
    Object.assign(item, patch);
    store.replace(data);
  }
  const port = (item: DriveSheetItem) => (item.kind === "OE" ? ownerEstimate : offerSpreadsheet);
  const vendorNamed = (procurementId: string, name: string) =>
    publication
      .existing(procurementId)
      .find((entry) => vendorNameKey(entry.name) === vendorNameKey(name));
  function offerVendor(batch: DriveBatch, item: DriveSheetItem): OfferVendor {
    const formA5 = formA5Of(batch, item);
    if (formA5) return { kind: "FORM_A5", name: formA5.vendorName.trim() || formA5.vendor };
    const existing = item.vendorId
      ? publication.existing(batch.procurementId).find((entry) => entry.id === item.vendorId)
      : vendorNamed(batch.procurementId, item.vendor ?? "");
    return existing
      ? { kind: "EXISTING", name: existing.name }
      : { kind: "NEW", name: item.vendorName ?? item.vendor ?? "" };
  }
  /**
   * The Vendor a Rincian Penawaran is saved to: the Vendor of that name, made now through the Vendor
   * command when the Pengadaan has none yet, even before its Form A5 is confirmed.
   */
  async function offerVendorId(batch: DriveBatch, item: DriveSheetItem) {
    if (item.vendorId) return item.vendorId;
    const { name } = offerVendor(batch, item);
    const vendor = vendorNamed(batch.procurementId, name);
    if (vendor) return vendor.id;
    if (!name.trim()) throw new Error("Nama Vendor belum diisi.");
    const { id } = await vendors.addVendor(batch.procurementId, name.trim());
    // Made once: a failed save is tried again on this Vendor, under this name.
    changeSheet(batch.id, item.id, { vendorId: id });
    return id;
  }
  /** "Konfirmasi" of an OE or Rincian Penawaran: saves it on its table and confirms it. */
  async function saveSheet(batch: DriveBatch, item: DriveSheetItem) {
    if (!item.workbook || !item.sheetId) return;
    changeSheet(batch.id, item.id, { saving: true, error: undefined });
    try {
      let document = item.document;
      if (!document && item.kind === "OE")
        refuseOeDuringWorkspaceDraft(oeWorkspaceDraft, batch.procurementId);
      if (!document) {
        const table = {
          pendingId: item.workbook.id,
          sheetId: item.sheetId,
          procurementId: batch.procurementId,
        };
        const saved =
          item.kind === "OE"
            ? await ownerEstimate.publish(table)
            : await offerSpreadsheet.publish({
                ...table,
                vendorId: await offerVendorId(batch, item),
              });
        // Saved once: a failed confirmation is tried again on this document.
        document = { id: saved.id, revision: saved.revision };
        changeSheet(batch.id, item.id, { document });
      }
      await port(item).saveAndConfirm({
        documentId: document.id,
        expectedRevision: document.revision,
        edits: [],
        acknowledged: true,
      });
      changeSheet(batch.id, item.id, { phase: "confirmed", saving: false });
    } catch (error) {
      changeSheet(batch.id, item.id, {
        saving: false,
        error: error instanceof Error ? error.message : "Berkas belum tersimpan.",
      });
    }
  }
  /** A Rincian Penawaran skipped with its Form A5 is never saved; its tables stay on view only. */
  function releaseOffers(batchId: string, formA5Id: string) {
    const batch = find(batchId);
    for (const offer of batch?.items ?? [])
      if (offer.kind === "OFFER" && offer.workbook && formA5Of(batch!, offer)?.id === formA5Id)
        offerSpreadsheet.release(offer.workbook.id);
  }
  const readingId = (batchId: string, itemId: string) => `${batchId}:${itemId}`;
  /**
   * A Rincian Penawaran confirmed first made the Vendor of its Form A5. That Vendor has no Form A5
   * yet, so the Form A5 goes to it without asking "Pilih Form A5 yang digunakan".
   */
  function offersVendor(batch: DriveBatch, entry: DriveA5Item) {
    const made = batch.items.find(
      (item): item is DriveSheetItem =>
        item.kind === "OFFER" && Boolean(item.vendorId) && formA5Of(batch, item)?.id === entry.id,
    )?.vendorId;
    const vendor = publication.existing(batch.procurementId).find((v) => v.id === made);
    return vendor &&
      !vendor.document &&
      vendorNameKey(vendor.name) === vendorNameKey(entry.vendorName)
      ? vendor
      : undefined;
  }
  function targetOffersVendor(batchId: string, itemId: string) {
    const batch = find(batchId);
    const entry = formA5(batchId, itemId);
    const vendor = batch && !entry.target ? offersVendor(batch, entry) : undefined;
    if (vendor) change(batchId, itemId, { target: copy(vendor) });
  }
  /** The page shows it skipped at once; a refusal shows it again on the next load. */
  const keepSkipped = (batchId: string, itemId: string) =>
    void drive.skip?.(batchId, itemId).catch(() => undefined);
  // The Vendor a Rincian Penawaran made for its Form A5 is where that Form A5 goes, not a conflict.
  const conflicts = (batch: DriveBatch) =>
    intakeConflicts(asIntakeBatch(batch), publication.existing(batch.procurementId)).filter(
      (conflict) =>
        !(
          conflict.items.length === 1 &&
          conflict.existing &&
          offersVendor(batch, conflict.items[0] as DriveA5Item)?.id === conflict.existing.id
        ),
    );
  const use: DriveBatchUseCases = {
    reviewWorkflow,
    conflicts: (batchId) => {
      const batch = find(batchId);
      return batch ? conflicts(batch) : [];
    },
    edit: (batchId, itemId, patch) => {
      const current = formA5(batchId, itemId);
      if (current.phase !== "ready" || current.publishing) return;
      change(batchId, itemId, {
        ...patch,
        error: undefined,
        ...(patch.vendorName !== undefined ? { target: undefined } : {}),
        ...(patch.vendorName !== undefined || patch.values ? { acknowledged: false } : {}),
      });
    },
    retry: async (batchId, itemId) => {
      const current = formA5(batchId, itemId);
      if (!current.unread || current.reading || current.phase !== "ready" || current.publishing)
        return;
      change(batchId, itemId, { reading: true, error: undefined });
      try {
        const candidate = await extraction.extract(
          assets.file(current.source.id),
          readingId(batchId, itemId),
        );
        if (candidate.sha256 !== current.source.sha256)
          throw new Error("Berkas dan hasil ekstraksi tidak cocok. Coba lagi.");
        const latest = formA5(batchId, itemId);
        if (!latest.reading) return;
        // Figures the Evaluator already typed are corrections and stay.
        const values = { ...latest.values };
        for (const key of a5Keys) if (!values[key].trim()) values[key] = candidate.values[key];
        if (!values.komponen_biaya && candidate.values.komponen_biaya)
          values.komponen_biaya = candidate.values.komponen_biaya;
        change(batchId, itemId, {
          candidate,
          values,
          vendorName: latest.vendorName.trim() ? latest.vendorName : candidate.vendorName,
          percentInputs: undefined,
          acknowledged: false,
          unread: false,
          reading: false,
        });
      } catch (error) {
        if (find(batchId) && formA5(batchId, itemId).reading)
          change(batchId, itemId, {
            reading: false,
            error: error instanceof Error ? error.message : "Form A5 belum terbaca.",
          });
      }
    },
    skip: (batchId, itemId) => {
      const current = formA5(batchId, itemId);
      if (current.phase !== "ready" || current.publishing) return;
      if (current.reading) extraction.cancel(readingId(batchId, itemId));
      change(batchId, itemId, { phase: "skipped", reading: false, error: undefined });
      releaseOffers(batchId, itemId);
      keepSkipped(batchId, itemId);
    },
    resolve: (batchId, key, selected) => {
      const batch = find(batchId);
      const conflict = batch && conflicts(batch).find((c) => c.key === key);
      if (
        !conflict ||
        !selected ||
        (!conflict.items.some((i) => i.id === selected) && selected !== conflict.existing?.id)
      )
        throw new Error("Pilihan konflik tidak valid.");
      for (const entry of conflict.items) {
        if (entry.id !== selected) {
          change(batchId, entry.id, { phase: "skipped" });
          releaseOffers(batchId, entry.id);
          keepSkipped(batchId, entry.id);
        } else
          change(batchId, entry.id, {
            target: conflict.existing ? copy(conflict.existing) : undefined,
            error: undefined,
          });
      }
    },
    save: async (batchId, itemId) => {
      targetOffersVendor(batchId, itemId);
      const batch = find(batchId);
      const entry = formA5(batchId, itemId);
      if (!batch || entry.phase !== "ready" || entry.publishing || entry.reading)
        throw new Error("Form A5 belum siap disimpan.");
      if (conflicts(batch).some((c) => c.items.some((i) => i.id === itemId)))
        throw new Error("Pilih Form A5 yang digunakan sebelum menyimpan.");
      const draft = reviewWorkflow === "SAVE_CONFIRMS" ? { ...entry, acknowledged: true } : entry;
      validateIntakeDraft(draft);
      const reviewed = { ...draft, values: reconciledA5Values(draft.values) };
      change(batchId, itemId, { publishing: true, error: undefined });
      try {
        const { documentId } = await publication.publish(batch.procurementId, copy(reviewed));
        change(batchId, itemId, { phase: "confirmed", documentId, publishing: false });
      } catch (error) {
        change(batchId, itemId, {
          publishing: false,
          error: error instanceof Error ? error.message : "Form A5 belum tersimpan.",
        });
        throw error;
      }
    },
    offerVendor: (batchId, itemId) => {
      const batch = find(batchId);
      const item = batch?.items.find((entry) => entry.id === itemId);
      return batch && item?.kind === "OFFER" ? offerVendor(batch, item) : undefined;
    },
    nameVendor: (batchId, itemId, name) => {
      const batch = find(batchId);
      const current = sheetItem(batchId, itemId);
      if (!batch || current.phase !== "ready" || current.saving) return;
      if (offerVendor(batch, current).kind !== "NEW") return;
      changeSheet(batchId, itemId, { vendorName: name, error: undefined });
    },
    open: async (batchId, itemId) => {
      const current = sheetItem(batchId, itemId);
      if (current.workbook || current.reading || current.phase !== "ready") return;
      changeSheet(batchId, itemId, { reading: true, error: undefined });
      try {
        const file = await drive.source(current.file);
        const prepared = await port(current).prepare(file, () => {});
        const latest = find(batchId);
        if (latest && driveItemStatus(latest, sheetItem(batchId, itemId)) === "dilewati")
          port(current).release(prepared.id);
        changeSheet(batchId, itemId, {
          reading: false,
          workbook: {
            id: prepared.id,
            sheets: prepared.sheets.map((sheet) => copy(sheet.table)),
          },
          sheetId: prepared.sheetId ?? prepared.sheets[0]?.id,
        });
      } catch (error) {
        changeSheet(batchId, itemId, {
          reading: false,
          error: error instanceof Error ? error.message : "Berkas belum terbaca.",
        });
      }
    },
    readAll: async (batchId) => {
      for (const item of find(batchId)?.items ?? []) {
        if (item.kind === "FORM_A5") continue;
        const batch = find(batchId);
        if (!batch || driveItemStatus(batch, sheetItem(batchId, item.id)) !== "periksa") continue;
        await use.open(batchId, item.id);
      }
    },
    chooseSheet: (batchId, itemId, sheetId) => {
      const current = sheetItem(batchId, itemId);
      if (current.phase !== "ready" || current.saving || current.document) return;
      if (!current.workbook?.sheets.some((sheet) => sheet.id === sheetId)) return;
      changeSheet(batchId, itemId, { sheetId });
    },
    confirm: async (batchId, itemId) => {
      const batch = find(batchId);
      const current = sheetItem(batchId, itemId);
      if (!batch || current.saving || driveItemStatus(batch, current) !== "periksa") return;
      if (!current.workbook) throw new Error("Tabel belum terbaca.");
      await saveSheet(batch, current);
      const saved = sheetItem(batchId, itemId);
      if (saved.phase !== "confirmed") throw new Error(saved.error ?? "Belum terkonfirmasi.");
    },
    confirmRest: async (batchId) => {
      // Form A5 first, each as "Simpan" would; one that needs a look of its own stays a draft:
      // unread, in conflict, with a warning, or with figures missing (Hery, 23 November 2026).
      for (const item of find(batchId)?.items ?? []) {
        const batch = find(batchId);
        if (!batch || item.kind !== "FORM_A5") continue;
        const entry = formA5(batchId, item.id);
        if (entry.phase !== "ready" || entry.unread || entry.reading || entry.publishing) continue;
        if (intakeWarnings(entry).length && !entry.acknowledged) continue;
        try {
          validateIntakeDraft({ ...entry, acknowledged: true });
        } catch {
          continue;
        }
        targetOffersVendor(batchId, item.id);
        const latest = find(batchId);
        if (!latest || conflicts(latest).some((c) => c.items.some((i) => i.id === item.id)))
          continue;
        await use.save(batchId, item.id).catch(() => undefined);
      }
      // Then the OE and Rincian Penawaran; one whose Form A5 stays a draft stays one too.
      for (const item of find(batchId)?.items ?? []) {
        if (item.kind === "FORM_A5") continue;
        const batch = find(batchId);
        if (!batch || driveItemStatus(batch, item) !== "periksa") continue;
        const formA5 = formA5Of(batch, item);
        if (formA5 && formA5.phase !== "confirmed") continue;
        if (!sheetItem(batchId, item.id).workbook) await use.open(batchId, item.id);
        await use.confirm(batchId, item.id).catch(() => undefined);
      }
      const batch = find(batchId);
      return batch
        ? batch.items.filter((item) => !finishedStatus(driveItemStatus(batch, item))).length
        : 0;
    },
    discardRest: (batchId) => {
      const batch = find(batchId);
      if (!batch) return;
      for (const item of batch.items) {
        if (finishedStatus(driveItemStatus(batch, item))) continue;
        if (item.kind === "FORM_A5") {
          if (item.phase !== "ready" || item.publishing) continue;
          if (item.reading) extraction.cancel(readingId(batchId, item.id));
          change(batchId, item.id, { phase: "skipped", reading: false, error: undefined });
          releaseOffers(batchId, item.id);
        } else {
          if (item.saving) continue;
          if (item.workbook) port(item).release(item.workbook.id);
          changeSheet(batchId, item.id, { phase: "skipped", error: undefined });
        }
        keepSkipped(batchId, item.id);
      }
    },
  };
  return use;
}
