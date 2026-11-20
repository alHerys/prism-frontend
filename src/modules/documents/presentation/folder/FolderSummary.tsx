import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { Question } from "@phosphor-icons/react/dist/csr/Question";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId, useMemo, useState } from "react";
import { Button } from "../../../../shared/ui/button";
import { SelectField } from "../../../../shared/ui/select-field";
import type { FolderFile, ReadyFolderCheck } from "../../domain/folder";
import { folderPreview } from "../../domain/folder-preview";
import type { FolderPreviewVendor, ProcurementDocuments } from "../../domain/folder-preview";
import { FileName, UnusedFiles } from "../../../../shared/ui/drive-folder/drive-files";
import { DocumentChip } from "./FolderPreviewParts";
import "./folder-preview.css";

/** A document of the folder, or the chip that says it is missing or already in the Pengadaan. */
function Document({
  label,
  file,
  inProcurement,
}: {
  label: string;
  file: FolderFile | null;
  inProcurement?: boolean;
}) {
  if (!file) return <DocumentChip label={label} file={null} inProcurement={inProcurement} />;
  return (
    <span className="folder-preview-document">
      <FileName file={file} />
      {file.alreadyPresent && <span className="badge">Sudah ada</span>}
    </span>
  );
}

function VendorRow({ vendor }: { vendor: FolderPreviewVendor }) {
  return (
    <tr>
      <th scope="row">
        <BuildingOffice size={16} aria-hidden="true" /> {vendor.name}
      </th>
      <td>
        <Document
          label="Form A5"
          file={vendor.formA5}
          inProcurement={vendor.inProcurement?.formA5}
        />
      </td>
      <td>
        <Document
          label="Rincian Penawaran"
          file={vendor.offer}
          inProcurement={vendor.inProcurement?.offer}
        />
      </td>
    </tr>
  );
}

/**
 * The checked folder on Detail Pengadaan, arranged like a Pengadaan that has its documents: the OE
 * on its own line, then a table with a row per Vendor and its Form A5 and Rincian Penawaran. The
 * preview only informs: a wrong file is fixed on Drive, then "Ulangi" reads the folder again.
 * "Batal" drops the check; none of the three works while the files are taken. After "Periksa lagi" it holds only the files new or
 * changed since the last pengambilan; the documents the Pengadaan already has count as present.
 */
export function FolderSummary({
  check,
  recheck,
  procurementHasOE,
  taking,
  takeFailed,
  onTake,
  onClose,
  onRetry,
}: {
  check: ReadyFolderCheck;
  /** "Periksa lagi": the files taken from this folder before, and what the Pengadaan has. */
  recheck?: { alreadyTaken: number; documents: ProcurementDocuments };
  /** The Pengadaan already has an OE, so the folder's is not taken. */
  procurementHasOE: boolean;
  taking: boolean;
  takeFailed: boolean;
  onTake: (oeFileId: string | null) => void;
  onClose: () => void;
  /** "Ulangi": reads the folder again, as Periksa folder does. */
  onRetry: () => void;
}) {
  const titleId = useId();
  const [oeFileId, setOeFileId] = useState<string | null>(null);
  const documents = recheck?.documents;
  const preview = useMemo(
    () => folderPreview(check.files, oeFileId, documents, procurementHasOE),
    [check.files, oeFileId, documents, procurementHasOE],
  );
  const { oeOptions, vendors, unknownVendor, unused, taken, missing } = preview;
  const noInput = !oeOptions.length && !vendors.length && !unknownVendor.length;
  const unchanged = recheck && !check.files.length;
  const take = () => onTake(preview.oe?.id ?? null);
  return (
    <section className="panel folder-summary" aria-labelledby={titleId}>
      <header className="folder-summary-head">
        <GoogleDriveLogo size={22} aria-hidden="true" />
        <h3 id={titleId}>{check.folder.name}</h3>
        <p>
          {recheck
            ? `${check.files.length} berkas baru atau berubah · ${vendors.length} Vendor · ${recheck.alreadyTaken} berkas sudah diambil sebelumnya`
            : `${check.files.length} berkas · ${vendors.length} Vendor`}
        </p>
      </header>
      {takeFailed && !taking && (
        <div className="folder-preview-banner" role="alert">
          <WarningCircle size={20} weight="fill" aria-hidden="true" />
          <span>Berkas belum tersimpan.</span>
          <Button className="small" onClick={take}>
            Coba lagi
          </Button>
        </div>
      )}
      {unchanged ? (
        <p className="folder-preview-empty">Tidak ada berkas baru atau berubah.</p>
      ) : noInput ? (
        <p className="folder-preview-empty">Tidak ada OE, Form A5, atau Rincian Penawaran.</p>
      ) : (
        <>
          <div className="folder-preview-oe">
            <span className="folder-preview-oe-label">Owner Estimate (OE)</span>
            {preview.oeKept ? (
              <span className="folder-preview-document-list">
                {oeOptions.map((file) => (
                  <FileName key={file.id} file={file} />
                ))}
              </span>
            ) : oeOptions.length > 1 ? (
              <SelectField
                ariaLabel={`${oeOptions.length} OE, pilih satu`}
                value={preview.oe?.id ?? ""}
                onValueChange={setOeFileId}
                items={oeOptions.map((file) => ({ value: file.id, label: file.name }))}
              />
            ) : (
              <Document label="OE" file={preview.oe} inProcurement={preview.oeInProcurement} />
            )}
          </div>
          {preview.oeKept && (
            <p className="alert" role="status">
              OE sudah ada di Pengadaan ini. OE dari folder tidak diambil.
            </p>
          )}
          {(vendors.length > 0 || unknownVendor.length > 0) && (
            <table className="folder-preview-matrix" aria-label="Vendor">
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col">Form A5</th>
                  <th scope="col">Rincian Penawaran</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((vendor) => (
                  <VendorRow key={vendor.name} vendor={vendor} />
                ))}
                {unknownVendor.length > 0 && (
                  <tr>
                    <th scope="row">
                      <Question size={16} aria-hidden="true" /> Vendor belum diketahui
                    </th>
                    <td colSpan={2}>
                      <span className="folder-preview-document-list">
                        {unknownVendor.map((file) => (
                          <FileName key={file.id} file={file} />
                        ))}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </>
      )}
      {unused.length > 0 && <UnusedFiles files={unused} open={noInput} />}
      <div className="folder-preview-footer">
        {missing > 0 && <span className="folder-preview-missing">{missing} dokumen kurang</span>}
        <Button disabled={taking} onClick={onRetry}>
          Ulangi
        </Button>
        <Button disabled={taking} onClick={onClose}>
          Batal
        </Button>
        <Button variant="primary" disabled={!taken.length || taking} onClick={take}>
          {taking ? "Menyimpan…" : `Ambil ${taken.length} berkas`}
        </Button>
      </div>
    </section>
  );
}
