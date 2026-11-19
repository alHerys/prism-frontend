import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useId, useMemo, useState } from "react";
import { Button } from "../../../../shared/ui/button";
import { Modal } from "../../../../shared/ui/modal";
import type { ReadyFolderCheck } from "../../domain/folder";
import { folderPreview } from "../../domain/folder-preview";
import type { ProcurementDocuments } from "../../domain/folder-preview";
import { OeSection, UnknownVendorCard, UnusedFiles, VendorCard } from "./FolderPreviewParts";
import "./folder-preview.css";

/**
 * The checked folder, the size of "Pilih Dokumen", arranged like a Pengadaan that has its
 * documents. Closing it or "Batal" drops the check; neither works while the files are taken.
 * After "Periksa lagi" it holds only the files new or changed since the last pengambilan; the
 * documents the Pengadaan already has count as present.
 */
export function FolderPreviewDialog({
  check,
  recheck,
  taking,
  takeFailed,
  onTake,
  onClose,
}: {
  check: ReadyFolderCheck;
  /** "Periksa lagi": the files taken from this folder before, and what the Pengadaan has. */
  recheck?: { alreadyTaken: number; documents: ProcurementDocuments };
  taking: boolean;
  takeFailed: boolean;
  onTake: (oeFileId: string | null) => void;
  onClose: () => void;
}) {
  const vendorTitle = useId();
  const [oeFileId, setOeFileId] = useState<string | null>(null);
  const documents = recheck?.documents;
  const preview = useMemo(
    () => folderPreview(check.files, oeFileId, documents),
    [check.files, oeFileId, documents],
  );
  const { oeOptions, vendors, unknownVendor, unused, taken, missing } = preview;
  const noInput = !oeOptions.length && !vendors.length && !unknownVendor.length;
  const unchanged = recheck && !check.files.length;
  const take = () => onTake(preview.oe?.id ?? null);
  return (
    <Modal
      className="folder-preview-dialog"
      open
      onOpenChange={(open) => {
        if (!open && !taking) onClose();
      }}
      title={
        <span className="folder-preview-title">
          <GoogleDriveLogo size={22} aria-hidden="true" />
          {check.folder.name}
        </span>
      }
      description={
        recheck
          ? `${check.files.length} berkas baru atau berubah · ${vendors.length} Vendor · ${recheck.alreadyTaken} berkas sudah diambil sebelumnya`
          : `${check.files.length} berkas · ${vendors.length} Vendor`
      }
    >
      <button
        type="button"
        className="icon-button folder-preview-close"
        aria-label="Tutup"
        disabled={taking}
        onClick={onClose}
      >
        <X size={22} aria-hidden="true" />
      </button>
      {takeFailed && !taking && (
        <div className="folder-preview-banner" role="alert">
          <WarningCircle size={20} weight="fill" aria-hidden="true" />
          <span>Berkas belum tersimpan.</span>
          <Button className="small" onClick={take}>
            Coba lagi
          </Button>
        </div>
      )}
      <div className="folder-preview-body">
        {unchanged ? (
          <p className="folder-preview-empty">Tidak ada berkas baru atau berubah.</p>
        ) : noInput ? (
          <p className="folder-preview-empty">Tidak ada OE, Form A5, atau Rincian Penawaran.</p>
        ) : (
          <>
            <OeSection
              options={oeOptions}
              chosen={preview.oe}
              inProcurement={preview.oeInProcurement}
              onChoose={setOeFileId}
            />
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
        <Button disabled={taking} onClick={onClose}>
          Batal
        </Button>
        <Button variant="primary" disabled={!taken.length || taking} onClick={take}>
          {taking ? "Menyimpan…" : `Ambil ${taken.length} berkas`}
        </Button>
      </div>
    </Modal>
  );
}
