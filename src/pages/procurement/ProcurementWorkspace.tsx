import { useSearchParams } from "react-router";
import { VendorDocumentDialog } from "../../modules/documents/presentation/VendorDocumentDialog";
import type { Procurement, Vendor } from "../../modules/procurement/domain/models";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import { UploadPanel } from "../../modules/documents/presentation/UploadPanel";
import { VendorCollection } from "../../modules/procurement/presentation/VendorCollection";
import { A5DropArea } from "../../modules/documents/presentation/A5DropArea";
import { FolderLinkCard } from "../../modules/documents/presentation/FolderLinkCard";
import { useFolderIntakeData } from "../../modules/documents/presentation/binding";
import { ProcurementSources } from "./ProcurementSources";
import type { DocumentSource } from "./ProcurementSources";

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
  const folders = useFolderIntakeData();
  // On the evaluation the vendor parameter selects a Harga Timpang result instead.
  const showsEvaluation = ["hea", "harga"].includes(params.get("tab") ?? "");
  const selectedVendor = showsEvaluation
    ? undefined
    : vendors.find((vendor) => vendor.id === params.get("vendor"));
  const closeDocuments = () => {
    const next = new URLSearchParams(params);
    next.delete("vendor");
    setParams(next);
  };
  // Uploads stay first, as before; a Pengadaan with a folder link or a folder being checked opens on Drive.
  const hasFolder =
    folders.links.some((link) => link.procurementId === procurement.id) ||
    folders.checks.some(
      (check) => check.procurementId === procurement.id && check.phase !== "idle",
    );
  const chosen = params.get("sumber");
  const source: DocumentSource =
    chosen === "drive" || chosen === "manual" ? chosen : hasFolder ? "drive" : "manual";
  // An empty Pengadaan on Drive shows only the link; once it has an OE or a Vendor, its documents
  // stay below the tabs whatever their source.
  const empty = vendors.length === 0 && !documents.some((document) => document.kind === "OE");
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
          <UploadPanel procurementId={procurement.id} scope="procurement" />
          <A5DropArea procurementId={procurement.id} onManualAdd={onAddVendor}>
            {(addButton, emptyUpload) => (
              <VendorCollection
                vendors={vendors}
                documents={documents}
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
