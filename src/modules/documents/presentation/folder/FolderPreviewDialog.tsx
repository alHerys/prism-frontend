import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Modal } from "../../../../shared/ui/modal";
import type { ReadyFolderCheck } from "../../domain/folder";

/** The checked folder, the size of "Pilih Dokumen". Closing it drops the check. */
export function FolderPreviewDialog({
  check,
  onClose,
}: {
  check: ReadyFolderCheck;
  onClose: () => void;
}) {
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
    >
      <button
        type="button"
        className="icon-button folder-preview-close"
        aria-label="Tutup"
        onClick={onClose}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <p className="folder-preview-meta">{check.files.length} berkas</p>
    </Modal>
  );
}
