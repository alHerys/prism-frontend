import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { File } from "@phosphor-icons/react/dist/csr/File";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { FolderSimple } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { useId, useState } from "react";
import type { DriveFile, FolderFileFormat, FolderFileProblem } from "../../kernel/drive-folder";
import { unusedReason } from "./messages";
import "./drive-folder.css";

// A Google Sheet is read as a spreadsheet, so it looks like an XLSX.
export const fileIcons: Record<FolderFileFormat, typeof File> = {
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

export function FileName({ file }: { file: DriveFile }) {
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

/** A file "Tidak dipakai", with the reason the preview shows. */
export interface UnusedDriveFile {
  file: DriveFile;
  reason: FolderFileProblem;
}

/**
 * "Tidak dipakai (N)", closed unless nothing in the folder can be used. `reasons` replaces the
 * text of some reasons where the folder is read for something else.
 */
export function UnusedFiles({
  files,
  open,
  reasons,
}: {
  files: UnusedDriveFile[];
  open: boolean;
  reasons?: Partial<Record<FolderFileProblem, string>>;
}) {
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
            <span className="folder-preview-reason">
              {reasons?.[reason] ?? unusedReason(file, reason)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
