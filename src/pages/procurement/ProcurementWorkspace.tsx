import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { VendorDocumentDialog } from "../../modules/documents/presentation/VendorDocumentDialog";
import {
  useDriveBatchData,
  useOwnerEstimateReading,
} from "../../modules/documents/presentation/binding";
import { driveDrafts } from "../../modules/documents/application/queries";
import type { Procurement, Vendor } from "../../modules/procurement/domain/models";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import { UploadPanel } from "../../modules/documents/presentation/UploadPanel";
import { VendorCollection } from "../../modules/procurement/presentation/VendorCollection";
import type { VendorDraft } from "../../modules/procurement/presentation/VendorCollection";
import { A5DropArea } from "../../modules/documents/presentation/A5DropArea";
import { FolderLinkCard } from "../../modules/documents/presentation/FolderLinkCard";
import { ProcurementSources } from "./ProcurementSources";
import type { DocumentCard } from "./WorkStageRail";
import type { DocumentSource } from "./ProcurementSources";
import {
  useHistoricalPricesCommands,
  useHistoricalPricesData,
} from "../../modules/historical-prices/presentation/binding";
import { oeStatusOf } from "../../modules/historical-prices/domain/oe-workspace";

/** The OE card or the Identitas & vendor card of Dokumen, when it is shown. */
export const findDocumentCard = (root: HTMLElement, card: DocumentCard) =>
  root.querySelector<HTMLElement>(
    `.procurement-summary-layout > ${card === "oe" ? ".upload-card" : ".a5-drop-area"}`,
  );

/** Form A5 and Rincian Penawaran of this Pengadaan still waiting in a Drive review. */
function useVendorDrafts(procurementId: string) {
  const batches = useDriveBatchData();
  return useMemo(
    () =>
      driveDrafts(batches).flatMap((draft): VendorDraft[] =>
        draft.procurementId === procurementId && draft.kind !== "OE" && draft.vendorName
          ? [
              {
                kind: draft.kind,
                vendorName: draft.vendorName,
                failed: draft.failed,
                to: `/pengadaan/${encodeURIComponent(procurementId)}/impor-drive/${encodeURIComponent(draft.batchId)}?dokumen=${encodeURIComponent(draft.itemId)}`,
              },
            ]
          : [],
      ),
    [batches, procurementId],
  );
}

export function ProcurementWorkspace({
  procurement,
  documents,
  vendors,
  onAddVendor,
}: {
  procurement: Procurement;
  documents: DocumentRecord[];
  vendors: Vendor[];
  onAddVendor: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const drafts = useVendorDrafts(procurement.id);
  const bank = useHistoricalPricesData();
  const bankCommands = useHistoricalPricesCommands();
  const oeStatus = oeStatusOf(procurement.id, bank.workspaceDrafts, bank.documents);
  // OE Workspace opens only for a Pengadaan whose OE was not uploaded.
  const oeWorkspace =
    oeStatus === "none" || oeStatus === "draft"
      ? {
          to: `/bank/workspace/${encodeURIComponent(procurement.id)}`,
          drafting: oeStatus === "draft",
          discard: () => bankCommands.discardWorkspaceDraft(procurement.id),
        }
      : undefined;
  // Only on Dokumen; on Harga Timpang the vendor parameter selects its result instead.
  const selectedVendor = vendors.find((vendor) => vendor.id === params.get("vendor"));
  const closeDocuments = () => {
    const next = new URLSearchParams(params);
    next.delete("vendor");
    setParams(next);
  };
  // Every Pengadaan opens on Drive; a tab chosen on the page is kept in the address while it stays open.
  const source: DocumentSource = params.get("sumber") === "manual" ? "manual" : "drive";
  const readingOE = useOwnerEstimateReading(procurement.id);
  // An empty Pengadaan on Drive shows only the link; once it has an OE, an OE being read, an OE
  // Workspace Draft or a Vendor, its documents stay below the tabs whatever their source.
  const empty =
    vendors.length === 0 &&
    !oeWorkspace?.drafting &&
    !readingOE &&
    !documents.some((document) => document.kind === "OE");
  const showsDocuments = source === "manual" || !empty;
  const chooseSource = (next: DocumentSource) => {
    const copy = new URLSearchParams(params);
    copy.set("sumber", next);
    setParams(copy, { replace: true });
  };
  return (
    <ProcurementSources
      source={source}
      onSource={chooseSource}
      drive={<FolderLinkCard procurementId={procurement.id} />}
    >
      {showsDocuments && (
        <div className="procurement-summary-layout">
          {selectedVendor && (
            <VendorDocumentDialog
              key={selectedVendor.id}
              vendor={selectedVendor}
              documents={documents}
              onClose={closeDocuments}
            />
          )}
          <UploadPanel
            procurementId={procurement.id}
            scope="procurement"
            oeWorkspace={oeWorkspace}
          />
          <A5DropArea procurementId={procurement.id} onManualAdd={onAddVendor}>
            {(addButton, emptyUpload) => (
              <VendorCollection
                vendors={vendors}
                documents={documents}
                drafts={drafts}
                heading={{
                  title: "Identitas & vendor",
                  description: "Tambahkan vendor dan periksa dokumennya sebelum evaluasi.",
                }}
                actions={addButton}
                empty={emptyUpload}
              />
            )}
          </A5DropArea>
        </div>
      )}
    </ProcurementSources>
  );
}
