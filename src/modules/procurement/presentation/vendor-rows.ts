import type { Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import { vendorNameKey } from "../../../shared/kernel/vendor-name";

/** A Form A5 or Rincian Penawaran taken from a Folder Pengadaan and not finished yet. */
export interface VendorDraft {
  kind: "FORM_A5" | "OFFER";
  /** The Vendor, as the folder names it. */
  vendorName: string;
  /** Its file could not be read. */
  failed: boolean;
  /** Where it is reviewed. */
  to: string;
}

/** confirmed: Input Terkonfirmasi. review: a Draft to look at. failed: unreadable. missing: none. */
export type DocumentState = "confirmed" | "review" | "failed" | "missing";

export interface VendorDocument {
  state: DocumentState;
  /** The uploaded document, opened directly from its chip. */
  documentId?: string;
  /** A folder Draft, opened in its review. */
  to?: string;
}

export interface VendorRow {
  vendor: Vendor;
  hasA5: boolean;
  hasOffer: boolean;
  a5: VendorDocument;
  offer: VendorDocument;
}

/** A folder Draft comes first: finishing its review replaces what the Vendor had. */
function vendorDocument(document?: DocumentRecord, draft?: VendorDraft): VendorDocument {
  if (draft) return { state: draft.failed ? "failed" : "review", to: draft.to };
  if (!document) return { state: "missing" };
  return {
    state: document.status === "CONFIRMED" ? "confirmed" : "review",
    documentId: document.id,
  };
}

const readable = (document: VendorDocument) =>
  document.state === "confirmed" || document.state === "review";

export function vendorRows(
  vendors: readonly Vendor[],
  documents: readonly DocumentRecord[],
  drafts: readonly VendorDraft[] = [],
): VendorRow[] {
  const byVendor = new Map<string, DocumentRecord[]>();
  for (const document of documents) {
    if (!document.vendorId || document.supersededBy || document.removedAt) continue;
    const owned = byVendor.get(document.vendorId) ?? [];
    owned.push(document);
    byVendor.set(document.vendorId, owned);
  }
  return vendors.map((vendor) => {
    const owned = (byVendor.get(vendor.id) ?? []).filter(
      (document) => document.procurementId === vendor.procurementId,
    );
    const draftOf = (kind: VendorDraft["kind"]) =>
      drafts.find(
        (draft) =>
          draft.kind === kind && vendorNameKey(draft.vendorName) === vendorNameKey(vendor.name),
      );
    const a5 = vendorDocument(
      owned.find((document) => document.kind === "FORM_A5"),
      draftOf("FORM_A5"),
    );
    const offer = vendorDocument(
      owned.find((document) => document.kind === "OFFER"),
      draftOf("OFFER"),
    );
    return {
      vendor,
      hasA5: readable(a5),
      hasOffer: readable(offer),
      a5,
      offer,
    };
  });
}
