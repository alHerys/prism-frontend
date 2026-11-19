import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { File } from "@phosphor-icons/react/dist/csr/File";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { FolderSimple } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { Question } from "@phosphor-icons/react/dist/csr/Question";
import { XCircle } from "@phosphor-icons/react/dist/csr/XCircle";
import { useId, useState } from "react";
import type { FolderFile, FolderFileFormat } from "../../domain/folder";
import type { FolderPreviewVendor, UnusedFolderFile } from "../../domain/folder-preview";
import { unusedReasons } from "./messages";

// A Google Sheet is read as a spreadsheet, so it looks like an XLSX.
const fileIcons: Record<FolderFileFormat, typeof File> = {
  PDF: FilePdf,
  XLSX: FileXls,
  GOOGLE_SHEET: FileXls,
  FOLDER: FolderSimple,
  OTHER: File,
};

const decimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1023.5 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${decimal.format(bytes / (1024 * 1024))} MB`;
}

export function FileName({ file }: { file: FolderFile }) {
  const Icon = fileIcons[file.format];
  return (
    <span className="folder-preview-file">
      <Icon size={20} aria-hidden="true" />
      <span className="folder-preview-file-name" title={file.name}>
        {file.name}
      </span>
      {file.byteSize !== null && (
        <span className="folder-preview-file-size">{fileSize(file.byteSize)}</span>
      )}
      {file.change && (
        <span className="badge info">{file.change === "NEW" ? "Baru" : "Berubah"}</span>
      )}
    </span>
  );
}

/**
 * Like a document chip on a Vendor card: green when the folder has it, grey when the Pengadaan
 * already has it, red when neither does.
 */
export function DocumentChip({
  label,
  file,
  inProcurement = false,
}: {
  label: string;
  file: FolderFile | null;
  /** After "Periksa lagi": the Pengadaan has this document, though the folder did not change it. */
  inProcurement?: boolean;
}) {
  const present = file !== null || inProcurement;
  const existing = file ? file.alreadyPresent : inProcurement;
  const Icon = present ? CheckCircle : XCircle;
  const tone = !present ? "error" : existing ? "" : "success";
  return (
    <span className={`badge ${tone} folder-preview-chip`}>
      <Icon size={14} aria-hidden="true" /> {label}
      {existing && " · sudah ada"}
      {!present && <span className="sr-only">, belum ada</span>}
    </span>
  );
}

export function OeSection({
  options,
  chosen,
  inProcurement,
  onChoose,
}: {
  options: FolderFile[];
  chosen: FolderFile | null;
  /** After "Periksa lagi": the Pengadaan already has an OE. */
  inProcurement?: boolean;
  onChoose: (fileId: string) => void;
}) {
  const titleId = useId();
  const group = useId();
  return (
    <section className="folder-preview-section" aria-labelledby={titleId}>
      <h3 id={titleId}>Owner Estimate (OE)</h3>
      {options.length > 1 ? (
        <fieldset className="folder-preview-oe-choice">
          <legend>{options.length} OE, pilih satu</legend>
          {options.map((file) => (
            <label key={file.id} className="folder-preview-oe">
              <input
                type="radio"
                name={group}
                checked={chosen?.id === file.id}
                onChange={() => onChoose(file.id)}
              />
              <FileName file={file} />
              {file.alreadyPresent && <span className="badge">Sudah ada</span>}
            </label>
          ))}
        </fieldset>
      ) : chosen ? (
        <div className="folder-preview-oe">
          <FileName file={chosen} />
          {chosen.alreadyPresent && <span className="badge">Sudah ada</span>}
        </div>
      ) : (
        <DocumentChip label="OE" file={null} inProcurement={inProcurement} />
      )}
    </section>
  );
}

function FileList({ files }: { files: FolderFile[] }) {
  return (
    <ul className="folder-preview-files">
      {files.map((file) => (
        <li key={file.id}>
          <FileName file={file} />
        </li>
      ))}
    </ul>
  );
}

export function VendorCard({ vendor }: { vendor: FolderPreviewVendor }) {
  const files = [vendor.formA5, vendor.offer].filter((file): file is FolderFile => file !== null);
  return (
    <article className="folder-preview-vendor">
      <BuildingOffice size={22} aria-hidden="true" />
      <h4>{vendor.name}</h4>
      <div className="folder-preview-chips">
        <DocumentChip
          label="Form A5"
          file={vendor.formA5}
          inProcurement={vendor.inProcurement?.formA5}
        />
        <DocumentChip
          label="Rincian Penawaran"
          file={vendor.offer}
          inProcurement={vendor.inProcurement?.offer}
        />
      </div>
      <FileList files={files} />
    </article>
  );
}

export function UnknownVendorCard({ files }: { files: FolderFile[] }) {
  return (
    <article className="folder-preview-vendor">
      <Question size={22} aria-hidden="true" />
      <h4>Vendor belum diketahui</h4>
      <FileList files={files} />
    </article>
  );
}

/** "Tidak dipakai (N)", closed unless nothing in the folder can be used. */
export function UnusedFiles({ files, open }: { files: UnusedFolderFile[]; open: boolean }) {
  const [expanded, setExpanded] = useState(open);
  const list = useId();
  return (
    <section className="folder-preview-section folder-preview-unused">
      <h3>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={list}
          onClick={() => setExpanded(!expanded)}
        >
          <CaretDown size={16} aria-hidden="true" />
          Tidak dipakai ({files.length})
        </button>
      </h3>
      <ul id={list} hidden={!expanded}>
        {files.map(({ file, reason }) => (
          <li key={file.id}>
            <FileName file={file} />
            <span className="folder-preview-reason">{unusedReasons[reason]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
