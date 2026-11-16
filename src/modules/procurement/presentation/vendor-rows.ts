import type { Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";

export interface VendorRow {
  vendor: Vendor;
  hasA5: boolean;
  hasOffer: boolean;
  /** The current Form A5 and Rincian Penawaran, opened directly from their chips. */
  a5Id?: string;
  offerId?: string;
}

export function vendorRows(
  vendors: readonly Vendor[],
  documents: readonly DocumentRecord[],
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
    const a5 = owned.find((document) => document.kind === "FORM_A5");
    const offer = owned.find((document) => document.kind === "OFFER");
    return { vendor, hasA5: !!a5, hasOffer: !!offer, a5Id: a5?.id, offerId: offer?.id };
  });
}
