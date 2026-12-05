import { Table } from "@phosphor-icons/react/dist/csr/Table";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { Link } from "react-router";
import { errorMessage } from "../../../../shared/kernel/error-message";
import { Modal } from "../../../../shared/ui/modal";
import { useToast } from "../../../../shared/ui/toast-provider";
import type { OeWorkspaceLink } from "../input-models";

/**
 * The OE card while the OE is drawn up in OE Workspace: Lanjutkan, or Hapus draft so an OE can be
 * uploaded instead (Hery, 5 December 2026). The Draft is removed as in OE Workspace.
 */
export function OeWorkspaceDraftCard({ workspace }: { workspace: OeWorkspaceLink }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const discard = workspace.discard;
  async function remove() {
    if (!discard) return;
    setBusy(true);
    setFailure("");
    try {
      await discard();
      setConfirming(false);
      toast("Draft OE dihapus.");
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="owner-estimate-document">
      <div className="owner-estimate-identity">
        <span className="owner-estimate-symbol">
          <Table size={28} aria-hidden="true" />
        </span>
        <strong>OE sedang disusun di OE Workspace</strong>
      </div>
      <div className="owner-estimate-actions">
        <Link className="btn small" to={workspace.to}>
          Lanjutkan
        </Link>
        {discard && (
          <button
            type="button"
            className="btn small owner-estimate-discard"
            onClick={() => setConfirming(true)}
          >
            <Trash size={16} aria-hidden="true" /> Hapus draft
          </button>
        )}
      </div>
      <Modal
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setConfirming(false);
            setFailure("");
          }
        }}
        title="Hapus draft OE?"
        description="Semua pekerjaan di draft ini dihapus."
      >
        {failure && (
          <p className="alert error" role="alert">
            {failure}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              setConfirming(false);
              setFailure("");
            }}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            {busy ? "Menghapus…" : "Hapus draft"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
