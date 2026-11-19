import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useId, useMemo, useState } from "react";
import { Button } from "../../../../shared/ui/button";
import { Modal } from "../../../../shared/ui/modal";
import type { ReadyFolderCheck } from "../../domain/folder";
import { folderPreview } from "../../domain/folder-preview";
import { OeSection, UnknownVendorCard, UnusedFiles, VendorCard } from "./FolderPreviewParts";
import "./folder-preview.css";

/**
 * The checked folder, the size of "Pilih Dokumen", arranged like a Pengadaan that has its
 * documents. Closing it or "Batal" drops the check.
 */
export function FolderPreviewDialog({
  check,
  onClose,
}: {
  check: ReadyFolderCheck;
  onClose: () => void;
}) {
  const vendorTitle = useId();
  const [oeFileId, setOeFileId] = useState<string | null>(null);
  const preview = useMemo(() => folderPreview(check.files, oeFileId), [check.files, oeFileId]);
  const { oeOptions, vendors, unknownVendor, unused, taken, missing } = preview;
  const noInput = !oeOptions.length && !vendors.length && !unknownVendor.length;
  return (
    <Modal
      className="folder-preview-dialog"
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        <span className="folder-preview-title">
          <GoogleDriveLogo size={22} aria-hidden="true" />
          {check.folder.name}
        </span>
      }
      description={`${check.files.length} berkas · ${vendors.length} Vendor`}
    >
      <button
        type="button"
        className="icon-button folder-preview-close"
        aria-label="Tutup"
        onClick={onClose}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <div className="folder-preview-body">
        {noInput ? (
          <p className="folder-preview-empty">Tidak ada OE, Form A5, atau Rincian Penawaran.</p>
        ) : (
          <>
            <OeSection options={oeOptions} chosen={preview.oe} onChoose={setOeFileId} />
            {(vendors.length > 0 || unknownVendor.length > 0) && (
              <section className="folder-preview-section" aria-labelledby={vendorTitle}>
                <h3 id={vendorTitle}>Vendor</h3>
                <div className="folder-preview-vendors">
                  {vendors.map((vendor) => (
                    <VendorCard key={vendor.name} vendor={vendor} />
                  ))}
                  {unknownVendor.length > 0 && <UnknownVendorCard files={unknownVendor} />}
                </div>
              </section>
            )}
          </>
        )}
        {unused.length > 0 && <UnusedFiles files={unused} open={noInput} />}
      </div>
      <div className="folder-preview-footer">
        {missing > 0 && <span className="folder-preview-missing">{missing} dokumen kurang</span>}
        <Button onClick={onClose}>Batal</Button>
        <Button variant="primary" disabled={!taken.length}>
          Ambil {taken.length} berkas
        </Button>
      </div>
    </Modal>
  );
}
