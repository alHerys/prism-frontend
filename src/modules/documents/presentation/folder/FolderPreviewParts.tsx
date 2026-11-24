import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { XCircle } from "@phosphor-icons/react/dist/csr/XCircle";
import type { FolderFile } from "../../domain/folder";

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
